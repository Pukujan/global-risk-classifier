import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ArrowLeftRight, CheckCircle2, ChevronDown, ChevronRight, Clock, Expand, GitBranch, Layers, MapPin, MessageSquare, Wrench } from "lucide-react";
import type {
  ComponentOriginItem,
  HoloPartShape,
  SupplyChainAnalysis,
} from "../../../server/supplyChainEngine.js";
import {
  Disclosure,
  MeterBar,
  MetricGauge,
  SpatialPanelHost,
  type PanelPlacement,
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

function geometryForShape(shape: HoloPartShape): THREE.BufferGeometry {
  if (shape === "ring") return new THREE.TorusGeometry(1.15, 0.16, 10, 32);
  if (shape === "cylinder") return new THREE.CylinderGeometry(0.65, 0.65, 0.42, 18);
  if (shape === "core") return new THREE.OctahedronGeometry(0.62, 1);
  if (shape === "frame") return new THREE.BoxGeometry(2.3, 0.28, 1.7);
  if (shape === "box") return new THREE.BoxGeometry(1.5, 0.34, 1.15);
  return new THREE.BoxGeometry(2.1, 0.12, 1.55); // plate
}

function buildBlueprintModel(
  scene: THREE.Scene,
  preset: "ebike" | "semiconductor" | "procedural",
  components: ComponentOriginItem[]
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

  if (preset === "ebike") {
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
  } else if (preset === "semiconductor") {
    const pcbGroup = new THREE.Group();
    const pcbMats: THREE.LineBasicMaterial[] = [];
    const pcbHits: THREE.Mesh[] = [];
    addWirePart(new THREE.BoxGeometry(2.9, 0.16, 2.1), "#F59E0B", "comp-pcb", pcbGroup, pcbMats, pcbHits, geos);
    for (let i = -3; i <= 3; i++) {
      addWirePart(new THREE.BoxGeometry(2.5, 0.24, 0.07), "#FBBF24", "comp-pcb", pcbGroup, pcbMats, pcbHits, geos, [0, -0.22, i * 0.26]);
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
    addWirePart(new THREE.BoxGeometry(1.9, 0.14, 1.5), "#00F59B", "comp-osat", osatGroup, osatMats, osatHits, geos);
    for (const x of [-0.64, 0.64]) {
      for (const z of [-0.36, 0.36]) {
        addWirePart(new THREE.BoxGeometry(0.3, 0.24, 0.48), "#7CFFC9", "comp-osat", osatGroup, osatMats, osatHits, geos, [x, 0.18, z]);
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
    addWirePart(new THREE.BoxGeometry(0.95, 0.18, 0.95), "#38BDF8", "comp-wafer", dieGroup, dieMats, dieHits, geos);
    for (const x of [-0.24, 0.24]) {
      for (const z of [-0.24, 0.24]) {
        addWirePart(new THREE.BoxGeometry(0.24, 0.2, 0.24), "#BAE6FD", "comp-wafer", dieGroup, dieMats, dieHits, geos, [x, 0.05, z]);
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
  } else {
    // Live Procedural 3D Layered Blueprint for ANY unseen custom product!
    const palette = ["#38BDF8", "#00F59B", "#F59E0B", "#7DD3FC", "#A7F3D0"];
    const count = Math.max(1, components.length);
    components.forEach((comp, idx) => {
      const grp = new THREE.Group();
      const lMats: THREE.LineBasicMaterial[] = [];
      const hits: THREE.Mesh[] = [];
      const color = palette[idx % palette.length];
      const geo = geometryForShape(comp.shape);
      const rot: [number, number, number] =
        comp.shape === "ring" ? [Math.PI / 2, 0, 0] : [0, 0, 0];
      addWirePart(geo, color, comp.id, grp, lMats, hits, geos, [0, 0, 0], rot);

      // Add a crisp inner core accent on plates/frames so every layer feels architectural
      if (comp.shape === "plate" || comp.shape === "frame") {
        addWirePart(
          new THREE.TorusGeometry(0.55, 0.04, 8, 28),
          color,
          comp.id,
          grp,
          lMats,
          hits,
          geos,
          [0, 0.08, 0],
          [Math.PI / 2, 0, 0]
        );
      }

      const norm = count === 1 ? 0 : idx / (count - 1) - 0.5;
      const restY = norm * 0.7;
      const expY = norm * 2.45;
      grp.position.set(0, restY, 0);
      root.add(grp);
      parts.push({
        id: comp.id,
        group: grp,
        restPos: new THREE.Vector3(0, restY, 0),
        explodePos: new THREE.Vector3(0, expY, 0),
        lineMats: lMats,
        hitMeshes: hits,
      });
    });
  }

  // Holographic circular emitter rings underneath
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
  loading = false,
  isCompact = false,
  externalPanelOpen = false,
  externalPanelSide = "left",
  onLocateOrigin,
  onPreviewAlternateOrigin,
  onAskAboutPart,
}: {
  supplyChain: SupplyChainAnalysis | null;
  loading?: boolean;
  isCompact?: boolean;
  externalPanelOpen?: boolean;
  externalPanelSide?: "left" | "right";
  onLocateOrigin: (jurisdictionId: string) => void;
  onPreviewAlternateOrigin?: (jurisdictionId: string) => void;
  onAskAboutPart: (question: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [explodeFactor, setExplodeFactor] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<"parts" | "assembly">("parts");
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [inspectorSide, setInspectorSide] = useState<"left" | "right">("right");
  const [mobileEdge, setMobileEdge] = useState<"bottom" | "top">("bottom");
  const [hubModeByPart, setHubModeByPart] = useState<
    Record<string, "primary" | "alternate">
  >({});
  const [compareOpen, setCompareOpen] = useState(false);

  const explodeRef = useRef(explodeFactor);
  explodeRef.current = explodeFactor;
  const selectedIdRef = useRef<string | null>(
    inspectorOpen ? selectedId : null
  );
  selectedIdRef.current = inspectorOpen ? selectedId : null;

  const components: ComponentOriginItem[] = supplyChain?.components ?? [];
  const assemblySteps = supplyChain?.assemblySteps ?? [];
  const preset = supplyChain?.modelPreset ?? "ebike";
  const activeComp =
    components.find((c) => c.id === selectedId) ?? components[0] ?? null;
  const activeHubMode: "primary" | "alternate" = activeComp
    ? hubModeByPart[activeComp.id] ?? "primary"
    : "primary";

  // Keep Blueprint inspector from colliding with Chat/Projects when external panel opens
  useEffect(() => {
    if (!externalPanelOpen) return;
    if (isCompact) {
      setInspectorOpen(false);
    } else if (inspectorSide === externalPanelSide) {
      setInspectorSide(externalPanelSide === "left" ? "right" : "left");
    }
  }, [externalPanelOpen, externalPanelSide, isCompact, inspectorSide]);

  // Esc closes the floating Blueprint inspector cleanly
  useEffect(() => {
    if (!inspectorOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInspectorOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspectorOpen]);

  useEffect(() => {
    if (components.length > 0 && !components.some((c) => c.id === selectedId)) {
      setSelectedId(components[0].id);
    }
  }, [components, selectedId]);

  const calloutDefs = useMemo(
    () =>
      components.map((c, idx) => {
        const total = Math.max(1, components.length);
        const y = Math.round(22 + (idx / Math.max(1, total - 1)) * 46);
        const mode = hubModeByPart[c.id] ?? "primary";
        const codeId =
          mode === "alternate"
            ? c.alternateOriginId ?? c.primaryOriginId
            : c.primaryOriginId;
        return {
          id: c.id,
          label: c.component,
          code: codeId.toUpperCase(),
          side: idx % 2 === 0 ? ("right" as const) : ("left" as const),
          y: total === 1 ? 48 : y,
        };
      }),
    [components, hubModeByPart]
  );

  const calloutDefsRef = useRef(calloutDefs);
  calloutDefsRef.current = calloutDefs;

  const compsSignature = useMemo(
    () => `${preset}:${components.map((c) => `${c.id}:${c.shape}`).join("|")}`,
    [preset, components]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container || components.length === 0) return;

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

    const model = buildBlueprintModel(scene, preset, components);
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
        if (hit) {
          setSelectedId(hit);
          setInspectorTab("parts");
          setInspectorOpen(true);
        } else {
          setInspectorOpen(false);
        }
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
        for (const def of calloutDefsRef.current) {
          const part = model.parts.find((x) => x.id === def.id);
          if (!part) continue;
          part.group.getWorldPosition(tmpVec);
          tmpVec.project(camera);
          const px = Math.max(10, Math.min(90, (tmpVec.x * 0.5 + 0.5) * 100));
          const py = Math.max(10, Math.min(90, (-tmpVec.y * 0.5 + 0.5) * 100));
          const elbowX = def.side === "right" ? 72 : 28;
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
  }, [compsSignature]);

  const highRiskCount = activeComp
    ? activeComp.rawMaterials.filter((m) => m.riskLevel === "high").length
    : 0;
  const riskPct = activeComp
    ? Math.round(
        (highRiskCount / Math.max(1, activeComp.rawMaterials.length)) * 100
      )
    : 0;
  const primaryTariff = activeComp
    ? activeComp.primaryTariffPct ??
      (activeComp.primaryOriginId === "cn"
        ? 25
        : activeComp.primaryOriginId === "tw" ||
          activeComp.primaryOriginId === "vn"
        ? 10
        : 4)
    : 0;
  const altTariff = activeComp
    ? activeComp.alternateTariffPct ?? 6
    : 0;
  const tariffPct = activeHubMode === "alternate" ? altTariff : primaryTariff;
  const activeOriginId = activeComp
    ? activeHubMode === "alternate"
      ? activeComp.alternateOriginId ?? activeComp.primaryOriginId
      : activeComp.primaryOriginId
    : "cn";
  const activeOriginLabel = activeComp
    ? activeHubMode === "alternate"
      ? activeComp.alternateOriginName
      : activeComp.primaryOriginName
    : "";
  const tariffDelta = altTariff - primaryTariff;
  const transitDelta = activeComp
    ? (activeComp.alternateTransitDays ?? 18) -
      (activeComp.primaryTransitDays ?? 24)
    : 0;

  const panelPlacement: PanelPlacement = isCompact ? mobileEdge : inspectorSide;
  const pushLeft =
    !isCompact &&
    ((inspectorOpen && inspectorSide === "left") ||
      (externalPanelOpen && externalPanelSide === "left"));
  const pushRight =
    !isCompact &&
    ((inspectorOpen && inspectorSide === "right") ||
      (externalPanelOpen && externalPanelSide === "right"));
  const pushCompactBottom = isCompact && inspectorOpen && mobileEdge === "bottom";
  const pushCompactTop = isCompact && inspectorOpen && mobileEdge === "top";

  return (
    <div className="fixed inset-0 bg-[#04080B] pt-[54px] overflow-hidden">
      {/* Full-Screen 3D Blueprint Stage — Smoothly Pushes Aside When Floating Panel Opens */}
      <div
        className={`relative h-full bg-[#06111B] overflow-hidden transition-all duration-300 ease-out ${
          pushLeft ? "ml-[456px] xl:ml-[496px]" : ""
        } ${pushRight ? "mr-[456px] xl:mr-[496px]" : ""} ${
          pushCompactBottom ? "pb-[min(54vh,456px)]" : ""
        } ${pushCompactTop ? "pt-[min(54vh,456px)]" : ""}`}
      >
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

        {loading && (
          <div className="absolute inset-0 bg-[#04080B]/70 backdrop-blur-sm flex items-center justify-center z-20">
            <div className="rounded-[10px] spatial-glass px-4 py-3 text-xs font-semibold text-[#00F59B]">
              Generating blueprint...
            </div>
          </div>
        )}

        {/* Live 3D-tracked engineering callout lines */}
        <svg
          ref={svgRef}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full"
        >
          {calloutDefs.map((c) => {
            const isSel = inspectorOpen && activeComp?.id === c.id;
            const stroke = isSel ? "#00F59B" : "#7DD3FC";
            return (
              <g key={c.id} opacity={isSel ? 0.96 : 0.6}>
                <polyline
                  data-bp-line={c.id}
                  points="50,50 72,24 95,24"
                  fill="none"
                  stroke={stroke}
                  strokeWidth="0.28"
                />
                <circle
                  data-bp-dot={c.id}
                  cx="50"
                  cy="50"
                  r="0.75"
                  fill={stroke}
                />
              </g>
            );
          })}
        </svg>

        {/* Clickable Un-Truncated Callout Annotations */}
        {calloutDefs.map((c) => {
          const isSel = inspectorOpen && activeComp?.id === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedId(c.id);
                setInspectorTab("parts");
                setInspectorOpen(true);
              }}
              style={{ top: `${c.y - 3}%` }}
              className={`absolute ${
                c.side === "right" ? "right-4" : "left-4"
              } max-w-[260px] truncate px-3 py-1.5 rounded-[8px] border font-mono-code text-xs font-semibold cursor-pointer transition-colors backdrop-blur-md ${
                isSel
                  ? "border-[#00F59B] bg-[#00F59B]/16 text-[#00F59B]"
                  : "border-[#38BDF8]/40 bg-[#081118]/88 text-[#BAE6FD] hover:border-[#00F59B] hover:text-[#EBF4FA]"
              }`}
            >
              {c.label} [{c.code}]
            </button>
          );
        })}

        {/* Product Title Tag */}
        <div className="pointer-events-none absolute top-3.5 left-4 rounded-[8px] spatial-glass px-3 py-1.5 flex items-center gap-2">
          <span className="text-xs font-semibold text-[#EBF4FA]">
            {supplyChain?.productCategory ?? "Product Blueprint"}
          </span>
          {supplyChain?.generatedLive && (
            <span className="font-mono-code text-[10px] text-[#00F59B]">
              Live 3D
            </span>
          )}
        </div>

        {/* Bottom Floating Explode Scrubber + Assembly Trigger */}
        <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto spatial-glass rounded-[9px] px-3 py-2 flex items-center gap-2.5">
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
              className="w-24 sm:w-36 accent-[#00F59B] cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              if (inspectorOpen && inspectorTab === "assembly") {
                setInspectorOpen(false);
              } else {
                setInspectorTab("assembly");
                setInspectorOpen(true);
              }
            }}
            className={`pointer-events-auto h-9 px-3 rounded-[9px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors backdrop-blur-md ${
              inspectorOpen && inspectorTab === "assembly"
                ? "border-[#00F59B] bg-[#00F59B]/16 text-[#00F59B]"
                : "border-[#94C5E8]/25 bg-[#081118]/90 text-[#EBF4FA] hover:border-[#38BDF8]"
            }`}
          >
            <Wrench size={13} className="text-[#00F59B]" />
            <span>Assembly ({assemblySteps.length})</span>
          </button>
        </div>
      </div>

      {/* Floating Click-To-Open Spatial Inspector (Slides In & Pushes 3D Hologram Aside) */}
      {inspectorOpen && (
        <SpatialPanelHost
          title={
            inspectorTab === "assembly"
              ? `Assembly (${assemblySteps.length})`
              : activeComp?.component ?? "Part Inspector"
          }
          icon={
            inspectorTab === "assembly" ? (
              <Wrench size={15} />
            ) : (
              <Layers size={15} />
            )
          }
          placement={panelPlacement}
          onFlip={() => {
            if (isCompact) {
              setMobileEdge((e) => (e === "bottom" ? "top" : "bottom"));
            } else {
              setInspectorSide((s) => (s === "left" ? "right" : "left"));
            }
          }}
          onClose={() => setInspectorOpen(false)}
        >
          <div className="px-3.5 py-2 border-b border-[#94C5E8]/15 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setInspectorTab("parts")}
              className={`flex-1 h-8 rounded-[7px] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                inspectorTab === "parts"
                  ? "bg-[#00F59B]/16 text-[#00F59B] border border-[#00F59B]/45"
                  : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
              }`}
            >
              <Layers size={13} />
              <span>Part details</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab("assembly")}
              className={`flex-1 h-8 rounded-[7px] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                inspectorTab === "assembly"
                  ? "bg-[#00F59B]/16 text-[#00F59B] border border-[#00F59B]/45"
                  : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
              }`}
            >
              <Wrench size={13} />
              <span>Assembly ({assemblySteps.length})</span>
            </button>
          </div>

          {inspectorTab === "parts" ? (
            <div className="flex-1 overflow-y-auto p-3.5 grid gap-3.5 content-start">
              {/* Compact Part Switcher Pills */}
              <div className="flex flex-wrap gap-1.5">
                {components.map((comp) => {
                  const isSel = activeComp?.id === comp.id;
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => setSelectedId(comp.id)}
                      className={`px-2.5 py-1 rounded-[7px] border text-[11px] font-semibold cursor-pointer transition-colors ${
                        isSel
                          ? "border-[#00F59B]/60 bg-[#00F59B]/14 text-[#00F59B]"
                          : "border-[#94C5E8]/18 bg-[#0D1924]/70 text-[#BDD0E0] hover:border-[#38BDF8]/45"
                      }`}
                    >
                      {comp.component}
                    </button>
                  );
                })}
              </div>

              {activeComp && (
                <>
                  <div className="flex items-start justify-around gap-2 pt-1">
                    <MetricGauge
                      value={riskPct}
                      max={100}
                      displayValue={`${riskPct}%`}
                      label="Material risk"
                      tone={
                        riskPct > 50 ? "danger" : riskPct > 25 ? "warn" : "accent"
                      }
                      size={84}
                    />
                    <MetricGauge
                      value={tariffPct}
                      max={35}
                      displayValue={`~${tariffPct}%`}
                      label="Est. tariff"
                      tone={tariffPct >= 20 ? "warn" : "accent"}
                      size={84}
                    />
                    <MetricGauge
                      value={activeComp.rawMaterials.length}
                      max={6}
                      displayValue={`${activeComp.rawMaterials.length}`}
                      label="Raw inputs"
                      tone="cyan"
                      size={84}
                    />
                  </div>

                <div className="rounded-[8px] border border-[#38BDF8]/30 bg-[#0D1924]/85 p-3 grid gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#38BDF8]">
                      Where to get this part
                    </span>
                    <button
                      type="button"
                      onClick={() => onLocateOrigin(activeOriginId)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] text-[10px] font-semibold cursor-pointer hover:bg-[#00F59B]/22"
                    >
                      <MapPin size={10} />
                      <span>Show {activeOriginLabel.split("/")[0].trim()} on Globe</span>
                    </button>
                  </div>
                  <div className="text-xs font-medium text-[#EBF4FA]">
                    {activeComp.whereToSource}
                  </div>
                </div>

                {/* Clickable Primary vs Alternate Sourcing Switcher + Live Diff */}
                <div className="grid gap-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={activeHubMode === "primary"}
                      onClick={() => {
                        setHubModeByPart((prev) => ({
                          ...prev,
                          [activeComp.id]: "primary",
                        }));
                        setCompareOpen((v) =>
                          activeHubMode === "primary" ? !v : true
                        );
                      }}
                      className={`text-left rounded-[8px] border px-3 py-2 cursor-pointer transition-colors ${
                        activeHubMode === "primary"
                          ? "border-[#00F59B]/60 bg-[#00F59B]/12"
                          : "border-[#94C5E8]/18 bg-[#0D1924]/70 hover:border-[#38BDF8]/45"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] text-[#90A8BC]">
                        <span className="truncate">Primary hub</span>
                        <span className="font-mono-code text-[10px] text-[#00F59B]">
                          ~{primaryTariff}%
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 font-mono-code text-sm font-semibold truncate ${
                          activeHubMode === "primary"
                            ? "text-[#00F59B]"
                            : "text-[#EBF4FA]"
                        }`}
                      >
                        {activeComp.primaryOriginName}
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-pressed={activeHubMode === "alternate"}
                      onClick={() => {
                        setHubModeByPart((prev) => ({
                          ...prev,
                          [activeComp.id]: "alternate",
                        }));
                        setCompareOpen(true);
                      }}
                      className={`text-left rounded-[8px] border px-3 py-2 cursor-pointer transition-colors ${
                        activeHubMode === "alternate"
                          ? "border-[#38BDF8]/70 bg-[#38BDF8]/14"
                          : "border-[#94C5E8]/18 bg-[#0D1924]/70 hover:border-[#38BDF8]/55"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] text-[#90A8BC]">
                        <span className="truncate">Alternate hub</span>
                        <span className="font-mono-code text-[10px] text-[#38BDF8]">
                          ~{altTariff}%
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 font-mono-code text-sm font-semibold truncate ${
                          activeHubMode === "alternate"
                            ? "text-[#38BDF8]"
                            : "text-[#EBF4FA]"
                        }`}
                      >
                        {activeComp.alternateOriginName}
                      </div>
                    </button>
                  </div>

                  {compareOpen && (
                    <div className="rounded-[9px] border border-[#38BDF8]/35 bg-[#081522]/90 p-3 grid gap-2.5 fade-slide-in">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EBF4FA]">
                          <ArrowLeftRight size={13} className="text-[#38BDF8]" />
                          <span>
                            {activeComp.primaryOriginName} vs{" "}
                            {activeComp.alternateOriginName}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setCompareOpen(false)}
                          className="text-[11px] text-[#90A8BC] hover:text-[#EBF4FA] cursor-pointer"
                        >
                          Hide
                        </button>
                      </div>

                      <div className="grid gap-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2 rounded-[6px] bg-[#04080B]/70 px-2.5 py-1.5">
                          <span className="text-[#90A8BC]">Est. tariff</span>
                          <div className="flex items-center gap-2 font-mono-code">
                            <span className="text-[#EBF4FA]">
                              ~{primaryTariff}% → ~{altTariff}%
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-[4px] ${
                                tariffDelta < 0
                                  ? "bg-[#00F59B]/15 text-[#00F59B]"
                                  : tariffDelta > 0
                                  ? "bg-[#F59E0B]/15 text-[#FDE68A]"
                                  : "bg-[#94C5E8]/15 text-[#90A8BC]"
                              }`}
                            >
                              {tariffDelta < 0
                                ? `${tariffDelta}%`
                                : tariffDelta > 0
                                ? `+${tariffDelta}%`
                                : "Same"}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-[6px] bg-[#04080B]/70 px-2.5 py-1.5">
                          <span className="text-[#90A8BC]">Est. transit</span>
                          <div className="flex items-center gap-2 font-mono-code">
                            <span className="text-[#EBF4FA]">
                              ~{activeComp.primaryTransitDays ?? 24}d → ~
                              {activeComp.alternateTransitDays ?? 18}d
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-[4px] ${
                                transitDelta < 0
                                  ? "bg-[#38BDF8]/18 text-[#7DD3FC]"
                                  : transitDelta > 0
                                  ? "bg-[#F59E0B]/15 text-[#FDE68A]"
                                  : "bg-[#94C5E8]/15 text-[#90A8BC]"
                              }`}
                            >
                              {transitDelta < 0
                                ? `${Math.abs(transitDelta)}d faster`
                                : transitDelta > 0
                                ? `+${transitDelta}d`
                                : "Same"}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-[6px] bg-[#04080B]/70 px-2.5 py-1.5">
                          <span className="text-[#90A8BC]">Unit cost</span>
                          <span className="font-mono-code text-[11px] text-[#EBF4FA] truncate">
                            {activeComp.primaryCostTier ?? "Baseline"} →{" "}
                            {activeComp.alternateCostTier ?? "Alternate"}
                          </span>
                        </div>
                      </div>

                      {activeComp.differenceSummary && (
                        <p className="m-0 text-xs text-[#C2D6E6] leading-relaxed">
                          {activeComp.differenceSummary}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            onLocateOrigin(
                              activeComp.alternateOriginId ??
                                activeComp.primaryOriginId
                            )
                          }
                          className="px-2.5 py-1.5 rounded-[6px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MapPin size={11} />
                          <span>
                            Locate{" "}
                            {activeComp.alternateOriginName.split("/")[0].trim()}
                          </span>
                        </button>

                        {onPreviewAlternateOrigin && (
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewAlternateOrigin(
                                activeComp.alternateOriginId ??
                                  activeComp.primaryOriginId
                              )
                            }
                            className="px-2.5 py-1.5 rounded-[6px] border border-[#F59E0B]/50 bg-[#3B2609]/80 text-[#FDE68A] hover:border-[#F59E0B] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <GitBranch size={11} />
                            <span>Preview route</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            onAskAboutPart(
                              `Compare sourcing ${activeComp.component} for ${supplyChain?.productCategory ?? "my product"} from ${activeComp.primaryOriginName} vs ${activeComp.alternateOriginName}: compare tariffs, import/export regulations, shipping safety rules, transit speed, and cost tradeoffs.`
                            )
                          }
                          className="px-2.5 py-1.5 rounded-[6px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquare size={11} />
                          <span>Deep compare</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid gap-1.5">
                  <span className="text-xs font-semibold text-[#EBF4FA]">
                    Raw materials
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
                      `Where should I source ${activeComp.component} for ${supplyChain?.productCategory ?? "my product"}, and what tariffs and alternatives exist?`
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
        ) : (
          <div className="flex-1 overflow-y-auto p-3.5 grid gap-2.5 content-start">
            {assemblySteps.map((st, idx) => {
              const isOpen = expandedStep === st.step;
              const linkedPart = st.partId
                ? components.find((c) => c.id === st.partId) ?? null
                : null;
              return (
                <div
                  key={st.step}
                  className={`rounded-[10px] border transition-colors ${
                    isOpen
                      ? "border-[#00F59B]/60 bg-[#0A1D28]"
                      : "border-[#94C5E8]/18 bg-[#0D1924]/75 hover:border-[#38BDF8]/50"
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      const nextOpen = isOpen ? null : st.step;
                      setExpandedStep(nextOpen);
                      if (nextOpen !== null) {
                        if (st.partId) setSelectedId(st.partId);
                        // Visually animate the 3D hologram to mirror the assembly stage
                        if (idx === assemblySteps.length - 1) {
                          setExplodeFactor(0.08);
                        } else if (idx === 0) {
                          setExplodeFactor(1.0);
                        } else {
                          setExplodeFactor(0.55);
                        }
                      }
                    }}
                    className="w-full text-left p-3 grid gap-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-code text-[11px] font-semibold text-[#00F59B]">
                          Step {st.step}
                        </span>
                        {st.typicalLeadTime && (
                          <span className="inline-flex items-center gap-1 font-mono-code text-[10px] text-[#90A8BC]">
                            <Clock size={10} />
                            <span>{st.typicalLeadTime}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[#38BDF8]/35 bg-[#0C2A3E]/85 text-[#BAE6FD] text-[10px] font-semibold">
                          <MapPin size={10} />
                          <span>{st.locationName}</span>
                        </span>
                        <span className="text-[#90A8BC]">
                          {isOpen ? (
                            <ChevronDown size={14} className="text-[#00F59B]" />
                          ) : (
                            <ChevronRight size={14} />
                          )}
                        </span>
                      </div>
                    </div>
                    <div className="text-xs font-semibold text-[#EBF4FA] leading-snug">
                      {st.title}
                    </div>
                    {!isOpen && (
                      <div className="text-xs text-[#90A8BC] leading-relaxed line-clamp-2">
                        {st.detail}
                      </div>
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-2 border-t border-[#94C5E8]/14 grid gap-3 fade-slide-in">
                      <p className="m-0 text-xs text-[#D3E3F0] leading-relaxed">
                        {st.detail}
                      </p>

                      {st.keyChecks && st.keyChecks.length > 0 && (
                        <div className="grid gap-1.5">
                          <span className="text-[11px] font-semibold text-[#38BDF8]">
                            Key tests &amp; checks
                          </span>
                          <div className="grid gap-1">
                            {st.keyChecks.map((chk, cIdx) => (
                              <div
                                key={cIdx}
                                className="flex items-start gap-1.5 text-xs text-[#C2D6E6] leading-snug"
                              >
                                <CheckCircle2
                                  size={12}
                                  className="text-[#00F59B] shrink-0 mt-0.5"
                                />
                                <span>{chk}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {st.whyThisHub && (
                        <div className="rounded-[7px] border border-[#94C5E8]/16 bg-[#04080B]/70 px-2.5 py-2 grid gap-0.5">
                          <span className="text-[10px] font-semibold text-[#90A8BC]">
                            Why {st.locationName}
                          </span>
                          <span className="text-xs text-[#C2D6E6] leading-relaxed">
                            {st.whyThisHub}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {linkedPart && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(linkedPart.id);
                              setInspectorTab("parts");
                            }}
                            className="px-2.5 py-1.5 rounded-[6px] border border-[#94C5E8]/28 bg-[#081118] text-[#EBF4FA] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Layers size={11} />
                            <span>Inspect {linkedPart.component.split("&")[0].trim()}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onLocateOrigin(st.locationId)}
                          className="px-2.5 py-1.5 rounded-[6px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MapPin size={11} />
                          <span>Show on Globe</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onAskAboutPart(
                              `Explain Step ${st.step} ("${st.title}") for manufacturing ${supplyChain?.productCategory ?? "this product"} in ${st.locationName}: walk through the factory process, required safety tests, typical lead times, common failure points, and cost tradeoffs in plain English.`
                            )
                          }
                          className="px-2.5 py-1.5 rounded-[6px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquare size={11} />
                          <span>Learn more in Chat</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        </SpatialPanelHost>
      )}
    </div>
  );
}
