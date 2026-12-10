import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Expand, MapPin, MessageSquare, RotateCw } from "lucide-react";
import type {
  ComponentOriginItem,
  SupplyChainAnalysis,
} from "../../../server/supplyChainEngine.js";
import {
  Disclosure,
  MeterBar,
  MetricGauge,
  Readout,
} from "./Instruments.js";

interface PartRig {
  id: string;
  group: THREE.Group;
  restPos: THREE.Vector3;
  explodePos: THREE.Vector3;
  lineMats: THREE.LineBasicMaterial[];
  hitMeshes: THREE.Mesh[];
}

function addWirePart(
  geo: THREE.BufferGeometry,
  color: string,
  partId: string,
  parent: THREE.Group,
  lineMats: THREE.LineBasicMaterial[],
  hitMeshes: THREE.Mesh[],
  geos: THREE.BufferGeometry[],
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0]
) {
  geos.push(geo);
  const edges = new THREE.EdgesGeometry(geo);
  geos.push(edges);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.88,
  });
  lineMats.push(mat);
  const wire = new THREE.LineSegments(edges, mat);
  wire.position.set(pos[0], pos[1], pos[2]);
  wire.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(wire);

  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const hit = new THREE.Mesh(geo, hitMat);
  hit.position.set(pos[0], pos[1], pos[2]);
  hit.rotation.set(rot[0], rot[1], rot[2]);
  hit.userData.partId = partId;
  hitMeshes.push(hit);
  parent.add(hit);
}

function buildBlueprintModel(
  scene: THREE.Scene,
  isSemiconductor: boolean
): {
  root: THREE.Group;
  parts: PartRig[];
  hitObjects: THREE.Object3D[];
  dispose: () => void;
} {
  const root = new THREE.Group();
  const parts: PartRig[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];

  if (!isSemiconductor) {
    // 1. Alloy Frame & Wheels (comp-frame)
    const frameGroup = new THREE.Group();
    const frameMats: THREE.LineBasicMaterial[] = [];
    const frameHits: THREE.Mesh[] = [];
    const wheelGeo = new THREE.TorusGeometry(0.95, 0.12, 10, 32);
    addWirePart(wheelGeo, "#38BDF8", "comp-frame", frameGroup, frameMats, frameHits, geos, [-1.5, -0.45, 0]);
    addWirePart(wheelGeo.clone(), "#38BDF8", "comp-frame", frameGroup, frameMats, frameHits, geos, [1.5, -0.45, 0]);
    const tubes: Array<[number, [number, number, number], number]> = [
      [1.6, [-0.08, 0.45, 0], -0.06],
      [1.72, [0.16, -0.02, 0], 0.62],
      [1.38, [-0.56, 0.05, 0], 0.22],
      [1.28, [-1.05, -0.45, 0], Math.PI / 2],
      [1.42, [-1.08, 0.02, 0], -0.78],
      [1.52, [1.18, 0.14, 0], 0.34],
    ];
    for (const [len, pos, rz] of tubes) {
      addWirePart(
        new THREE.CylinderGeometry(0.06, 0.06, len, 8),
        "#7DD3FC",
        "comp-frame",
        frameGroup,
        frameMats,
        frameHits,
        geos,
        pos,
        [0, 0, rz]
      );
    }
    addWirePart(
      new THREE.CylinderGeometry(0.045, 0.045, 1.0, 8),
      "#7DD3FC",
      "comp-frame",
      frameGroup,
      frameMats,
      frameHits,
      geos,
      [0.88, 0.88, 0],
      [Math.PI / 2, 0, 0]
    );
    root.add(frameGroup);
    parts.push({
      id: "comp-frame",
      group: frameGroup,
      restPos: new THREE.Vector3(0, 0, 0),
      explodePos: new THREE.Vector3(0, 0.85, 0),
      lineMats: frameMats,
      hitMeshes: frameHits,
    });

    // 2. Lithium-Ion Battery Pack (comp-cells)
    const batGroup = new THREE.Group();
    const batMats: THREE.LineBasicMaterial[] = [];
    const batHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.BoxGeometry(1.0, 0.34, 0.3),
      "#00F59B",
      "comp-cells",
      batGroup,
      batMats,
      batHits,
      geos,
      [0, 0, 0],
      [0, 0, 0.62]
    );
    for (let i = -2; i <= 2; i++) {
      addWirePart(
        new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8),
        "#7CFFC9",
        "comp-cells",
        batGroup,
        batMats,
        batHits,
        geos,
        [i * 0.14, i * 0.095, 0],
        [Math.PI / 2, 0, 0]
      );
    }
    batGroup.position.set(0.18, 0.04, 0);
    root.add(batGroup);
    parts.push({
      id: "comp-cells",
      group: batGroup,
      restPos: new THREE.Vector3(0.18, 0.04, 0),
      explodePos: new THREE.Vector3(0.82, -0.78, 0.72),
      lineMats: batMats,
      hitMeshes: batHits,
    });

    // 3. Rear Hub Motor & Controller (comp-motor)
    const motorGroup = new THREE.Group();
    const motorMats: THREE.LineBasicMaterial[] = [];
    const motorHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.CylinderGeometry(0.38, 0.38, 0.36, 16),
      "#F59E0B",
      "comp-motor",
      motorGroup,
      motorMats,
      motorHits,
      geos,
      [0, 0, 0],
      [Math.PI / 2, 0, 0]
    );
    addWirePart(
      new THREE.BoxGeometry(0.45, 0.24, 0.26),
      "#FBBF24",
      "comp-motor",
      motorGroup,
      motorMats,
      motorHits,
      geos,
      [0.64, 0.16, 0]
    );
    motorGroup.position.set(-1.5, -0.45, 0);
    root.add(motorGroup);
    parts.push({
      id: "comp-motor",
      group: motorGroup,
      restPos: new THREE.Vector3(-1.5, -0.45, 0),
      explodePos: new THREE.Vector3(-2.35, -0.95, 0.6),
      lineMats: motorMats,
      hitMeshes: motorHits,
    });
  } else {
    // Silicon Chip & Hardware Module
    const pcbGroup = new THREE.Group();
    const pcbMats: THREE.LineBasicMaterial[] = [];
    const pcbHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.BoxGeometry(2.9, 0.16, 2.1),
      "#F59E0B",
      "comp-pcb",
      pcbGroup,
      pcbMats,
      pcbHits,
      geos
    );
    for (let i = -3; i <= 3; i++) {
      addWirePart(
        new THREE.BoxGeometry(2.5, 0.24, 0.07),
        "#FBBF24",
        "comp-pcb",
        pcbGroup,
        pcbMats,
        pcbHits,
        geos,
        [0, -0.22, i * 0.26]
      );
    }
    pcbGroup.position.set(0, -0.58, 0);
    root.add(pcbGroup);
    parts.push({
      id: "comp-pcb",
      group: pcbGroup,
      restPos: new THREE.Vector3(0, -0.58, 0),
      explodePos: new THREE.Vector3(0, -1.35, 0),
      lineMats: pcbMats,
      hitMeshes: pcbHits,
    });

    const osatGroup = new THREE.Group();
    const osatMats: THREE.LineBasicMaterial[] = [];
    const osatHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.BoxGeometry(1.9, 0.14, 1.5),
      "#00F59B",
      "comp-osat",
      osatGroup,
      osatMats,
      osatHits,
      geos
    );
    for (const x of [-0.64, 0.64]) {
      for (const z of [-0.36, 0.36]) {
        addWirePart(
          new THREE.BoxGeometry(0.3, 0.24, 0.48),
          "#7CFFC9",
          "comp-osat",
          osatGroup,
          osatMats,
          osatHits,
          geos,
          [x, 0.18, z]
        );
      }
    }
    osatGroup.position.set(0, -0.1, 0);
    root.add(osatGroup);
    parts.push({
      id: "comp-osat",
      group: osatGroup,
      restPos: new THREE.Vector3(0, -0.1, 0),
      explodePos: new THREE.Vector3(0, 0.05, 0),
      lineMats: osatMats,
      hitMeshes: osatHits,
    });

    const dieGroup = new THREE.Group();
    const dieMats: THREE.LineBasicMaterial[] = [];
    const dieHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.BoxGeometry(0.95, 0.18, 0.95),
      "#38BDF8",
      "comp-wafer",
      dieGroup,
      dieMats,
      dieHits,
      geos
    );
    for (const x of [-0.24, 0.24]) {
      for (const z of [-0.24, 0.24]) {
        addWirePart(
          new THREE.BoxGeometry(0.24, 0.2, 0.24),
          "#BAE6FD",
          "comp-wafer",
          dieGroup,
          dieMats,
          dieHits,
          geos,
          [x, 0.05, z]
        );
      }
    }
    dieGroup.position.set(0, 0.24, 0);
    root.add(dieGroup);
    parts.push({
      id: "comp-wafer",
      group: dieGroup,
      restPos: new THREE.Vector3(0, 0.24, 0),
      explodePos: new THREE.Vector3(0, 1.2, 0),
      lineMats: dieMats,
      hitMeshes: dieHits,
    });
  }

  // Holographic circular emitter pad underneath the blueprint
  for (const [r, op] of [
    [2.35, 0.42],
    [1.85, 0.24],
    [2.85, 0.16],
  ]) {
    const ringGeo = new THREE.TorusGeometry(r, 0.016, 8, 72);
    const ringMat = new THREE.MeshBasicMaterial({
      color: "#38BDF8",
      transparent: true,
      opacity: op,
    });
    geos.push(ringGeo);
    extraMats.push(ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.65;
    root.add(ring);
  }

  scene.add(root);
  const hitObjects = parts.flatMap((p) => p.hitMeshes);

  return {
    root,
    parts,
    hitObjects,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
      parts.forEach((p) => {
        p.lineMats.forEach((m) => m.dispose());
        p.hitMeshes.forEach((h) => (h.material as THREE.Material).dispose());
      });
    },
  };
}

export function BlueprintWorkspace({
  supplyChain,
  isSemiconductor,
  onLocateOrigin,
  onAskAboutPart,
}: {
  supplyChain: SupplyChainAnalysis | null;
  isSemiconductor: boolean;
  onLocateOrigin: (jurisdictionId: string) => void;
  onAskAboutPart: (question: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [explodeFactor, setExplodeFactor] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const explodeRef = useRef(explodeFactor);
  explodeRef.current = explodeFactor;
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

  const calloutDefs = useMemo(
    () =>
      isSemiconductor
        ? [
            { id: "comp-wafer", label: "Silicon Logic Die", code: "TW", side: "right" as const, y: 24 },
            { id: "comp-osat", label: "OSAT & HBM", code: "SG", side: "left" as const, y: 50 },
            { id: "comp-pcb", label: "PCB & Heatsink", code: "CN", side: "right" as const, y: 78 },
          ]
        : [
            { id: "comp-frame", label: "Alloy Frame", code: "TW", side: "right" as const, y: 24 },
            { id: "comp-cells", label: "Battery Pack", code: "CN", side: "right" as const, y: 58 },
            { id: "comp-motor", label: "Hub Motor", code: "CN", side: "left" as const, y: 74 },
          ],
    [isSemiconductor]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(300, container.clientWidth || 720);
    const height = Math.max(260, container.clientHeight || 560);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.9, 6.4);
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

    const model = buildBlueprintModel(scene, isSemiconductor);
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    let dragging = false;
    let moved = 0;
    let prevX = 0;
    let prevY = 0;
    let rotY = 0.42;
    let rotX = 0.18;
    let camZ = 6.4;

    const pickPart = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(model.hitObjects, false);
      return hits[0]?.object?.userData?.partId ?? null;
    };

    const onDown = (e: PointerEvent) => {
      dragging = true;
      moved = 0;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        moved += Math.hypot(dx, dy);
        rotY += dx * 0.009;
        rotX = Math.max(-0.85, Math.min(0.85, rotX + dy * 0.008));
        prevX = e.clientX;
        prevY = e.clientY;
      } else {
        const hit = pickPart(e.clientX, e.clientY);
        renderer.domElement.style.cursor = hit ? "pointer" : "grab";
      }
    };
    const onUp = (e: PointerEvent) => {
      if (dragging && moved < 6) {
        const hit = pickPart(e.clientX, e.clientY);
        if (hit) setSelectedId(hit);
      }
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.altKey) {
        setExplodeFactor((f) =>
          Math.max(0, Math.min(1.3, Number((f - e.deltaY * 0.002).toFixed(2))))
        );
      } else {
        camZ = Math.max(3.6, Math.min(10.5, camZ + e.deltaY * 0.004));
      }
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let raf = 0;
    const tmpVec = new THREE.Vector3();
    const targetVec = new THREE.Vector3();

    const animate = () => {
      if (!dragging) rotY += 0.0038;
      model.root.rotation.y = rotY;
      model.root.rotation.x = rotX;
      camera.position.z += (camZ - camera.position.z) * 0.1;

      const factor = explodeRef.current;
      for (const p of model.parts) {
        targetVec.lerpVectors(p.restPos, p.explodePos, factor);
        p.group.position.lerp(targetVec, 0.1);
        const isSel = !selectedIdRef.current || selectedIdRef.current === p.id;
        for (const m of p.lineMats) {
          m.opacity = isSel ? 0.96 : 0.24;
        }
      }

      renderer.render(scene, camera);

      const svg = svgRef.current;
      if (svg) {
        for (const def of calloutDefs) {
          const part = model.parts.find((x) => x.id === def.id);
          if (!part) continue;
          part.group.getWorldPosition(tmpVec);
          tmpVec.project(camera);
          const px = Math.max(10, Math.min(90, (tmpVec.x * 0.5 + 0.5) * 100));
          const py = Math.max(10, Math.min(90, (-tmpVec.y * 0.5 + 0.5) * 100));
          const elbowX = def.side === "right" ? 74 : 26;
          const endX = def.side === "right" ? 95 : 5;
          const poly = svg.querySelector(`[data-bp-line="${def.id}"]`);
          const dot = svg.querySelector(`[data-bp-dot="${def.id}"]`);
          if (poly) {
            poly.setAttribute(
              "points",
              `${px.toFixed(1)},${py.toFixed(1)} ${elbowX},${def.y} ${endX},${def.y}`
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
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      model.dispose();
      renderer.dispose();
    };
  }, [isSemiconductor, calloutDefs]);

  const highRiskCount = activeComp
    ? activeComp.rawMaterials.filter((m) => m.riskLevel === "high").length
    : 0;
  const riskPct = activeComp
    ? Math.round(
        (highRiskCount / Math.max(1, activeComp.rawMaterials.length)) * 100
      )
    : 0;
  const tariffPct = activeComp
    ? activeComp.primaryOriginId === "cn"
      ? 25
      : activeComp.primaryOriginId === "tw"
      ? 6
      : 4
    : 0;

  return (
    <div className="fixed inset-0 bg-[#04080B] pt-[62px] pb-3 px-3 flex flex-col lg:flex-row gap-3 overflow-hidden">
      {/* Main Interactive 3D Blueprint Stage */}
      <div className="relative flex-1 min-h-[300px] rounded-[12px] border border-[#94C5E8]/18 bg-[#06111B] overflow-hidden">
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
          width="100%"
          height="100%"
        >
          <defs>
            <pattern
              id="blueprint-desktop-grid"
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke="#38BDF8"
                strokeOpacity="0.22"
                strokeWidth="0.75"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#blueprint-desktop-grid)" />
        </svg>

        <div ref={mountRef} className="relative w-full h-full" />

        {/* Live 3D-tracked engineering callout lines */}
        <svg
          ref={svgRef}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full"
        >
          {calloutDefs.map((c) => {
            const isSel = activeComp?.id === c.id;
            const stroke = isSel ? "#00F59B" : "#7DD3FC";
            return (
              <g key={c.id} opacity={isSel ? 0.95 : 0.55}>
                <polyline
                  data-bp-line={c.id}
                  points="50,50 74,24 95,24"
                  fill="none"
                  stroke={stroke}
                  strokeWidth="0.32"
                />
                <circle
                  data-bp-dot={c.id}
                  cx="50"
                  cy="50"
                  r="0.85"
                  fill={stroke}
                />
              </g>
            );
          })}
        </svg>

        {/* Clickable Callout Annotations */}
        {calloutDefs.map((c) => {
          const isSel = activeComp?.id === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              style={{ top: `${c.y - 4}%` }}
              className={`absolute ${
                c.side === "right" ? "right-3" : "left-3"
              } px-2.5 py-1 rounded-[7px] border font-mono-code text-[11px] font-semibold cursor-pointer transition-colors backdrop-blur-md ${
                isSel
                  ? "border-[#00F59B] bg-[#00F59B]/15 text-[#00F59B]"
                  : "border-[#38BDF8]/35 bg-[#081118]/85 text-[#BAE6FD] hover:border-[#38BDF8]"
              }`}
            >
              {c.label} [{c.code}]
            </button>
          );
        })}

        {/* Bottom Stage Explode Scrubber */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto spatial-glass rounded-[8px] px-3 py-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setExplodeFactor((v) => (v > 0.2 ? 0 : 1))}
              className={`px-2.5 py-1 rounded-[6px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                explodeFactor > 0.2
                  ? "border-[#00F59B]/60 bg-[#00F59B]/15 text-[#00F59B]"
                  : "border-[#94C5E8]/25 bg-[#0D1924] text-[#EBF4FA]"
              }`}
            >
              <Expand size={12} />
              <span>{explodeFactor > 0.2 ? "Exploded" : "Assembled"}</span>
            </button>
            <input
              type="range"
              min={0}
              max={1.2}
              step={0.05}
              value={explodeFactor}
              onChange={(e) => setExplodeFactor(Number(e.target.value))}
              aria-label="Assembly separation"
              className="w-24 sm:w-32 accent-[#00F59B] cursor-pointer"
            />
          </div>

          <div className="hidden sm:flex items-center gap-1.5 rounded-[8px] spatial-glass px-3 py-2 text-[11px] text-[#90A8BC]">
            <RotateCw size={12} className="text-[#38BDF8]" />
            <span>Click any 3D part or drag to spin</span>
          </div>
        </div>
      </div>

      {/* Orbit-Ops Visual Instrument Inspector for Selected 3D Part */}
      <aside className="w-full lg:w-[400px] max-h-[44vh] lg:max-h-none rounded-[12px] spatial-glass flex flex-col overflow-hidden shrink-0">
        <div className="px-4 py-3 border-b border-[#94C5E8]/15 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#EBF4FA] truncate m-0">
              {activeComp?.component ?? "Component Blueprint"}
            </h2>
          </div>
          {activeComp && (
            <button
              type="button"
              onClick={() => onLocateOrigin(activeComp.primaryOriginId)}
              className="px-2.5 py-1 rounded-[7px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#00F59B]/20 shrink-0"
            >
              <MapPin size={12} />
              <span>{activeComp.primaryOriginName}</span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid gap-4 content-start">
          {/* Circular Telemetry Gauges */}
          <div className="flex items-start justify-around gap-2">
            <MetricGauge
              value={riskPct}
              max={100}
              label="Material risk"
              sub={`${riskPct}%`}
              tone={riskPct > 50 ? "danger" : riskPct > 25 ? "warn" : "accent"}
              size={90}
            />
            <MetricGauge
              value={tariffPct}
              max={35}
              label="Est. tariff"
              sub={`~${tariffPct}%`}
              tone={tariffPct >= 20 ? "warn" : "accent"}
              size={90}
            />
            <MetricGauge
              value={activeComp?.rawMaterials.length ?? 0}
              max={6}
              label="Materials"
              sub={`${activeComp?.rawMaterials.length ?? 0} inputs`}
              tone="cyan"
              size={90}
            />
          </div>

          {activeComp && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Readout
                  label="Primary origin"
                  value={activeComp.primaryOriginName}
                  accent
                />
                <Readout
                  label="Alternate source"
                  value={activeComp.alternateOriginName}
                />
              </div>

              <div className="grid gap-2">
                <span className="text-xs font-semibold text-[#EBF4FA]">
                  Raw materials breakdown
                </span>
                {activeComp.rawMaterials.map((mat) => (
                  <MeterBar
                    key={mat.name}
                    label={mat.name}
                    value={
                      mat.riskLevel === "high"
                        ? 88
                        : mat.riskLevel === "medium"
                        ? 55
                        : 26
                    }
                    detail={mat.origin}
                    tone={
                      mat.riskLevel === "high"
                        ? "danger"
                        : mat.riskLevel === "medium"
                        ? "warn"
                        : "accent"
                    }
                    onClick={() => onLocateOrigin(mat.originId)}
                  />
                ))}
              </div>

              <Disclosure label="Tariff & freight notes">
                <div className="grid gap-1.5">
                  <div>{activeComp.tariffNote}</div>
                  <div>{activeComp.logisticsNote}</div>
                </div>
              </Disclosure>

              <button
                type="button"
                onClick={() =>
                  onAskAboutPart(
                    `Break down sourcing, tariffs, and alternative suppliers for ${activeComp.component}`
                  )
                }
                className="w-full py-2.5 px-3 rounded-[8px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] hover:bg-[#00F59B]/20 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <MessageSquare size={14} />
                <span>Ask Chat about {activeComp.component}</span>
              </button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
