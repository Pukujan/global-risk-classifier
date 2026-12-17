import { useEffect, useMemo, useRef, useState } from "react";
import {buildBlueprintModel, renderPart, finishes, lightStudio, type Finish} from "./machinery.js";
import * as THREE from "three";
import { registerTarget } from "../../hands/targets.js";
import { Box, ArrowLeftRight, CheckCircle2, ChevronDown, ChevronRight, Clock, Expand, Pause, Play, RotateCcw, GitBranch, Layers, MapPin, MessageSquare, Wrench } from "lucide-react";
import type {
  ComponentOriginItem,

  SupplyChainAnalysis,
} from "../../../server/supplyChainEngine.js";
import type { GyroState } from "./useGyroscope.js";
import {
  buildHubOverride,
  SPATIAL_HUB_MIME,
  type ComponentHubOverride,
  type SpatialHubPreset,
} from "./hubCatalog.js";
import {
  Disclosure,
  MeterBar,
  MetricGauge,
  SpatialPanelHost,
  type PanelPlacement,
} from "./Instruments.js";

// Both scales share a 560-unit radius and a centerline at y=228.
const stageScales = (["left", "right"] as const).map((side) => (
  <svg
    key={side}
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 96 456"
    className={`pointer-events-none absolute top-1/2 hidden h-[64%] w-auto max-w-[8%] -translate-y-1/2 opacity-20 lg:block ${
      side === "left" ? "left-[1%]" : "right-[1%] -scale-x-100"
    }`}
    fill="none"
    stroke="#F1F5F9"
  >
    <path d="M66.52 9.19 A560 560 0 0 0 66.52 446.81" />
    {Array.from({ length: 81 }, (_, index) => {
      const step = index - 40;
      const major = step % 10 === 0;
      return (
        <line
          key={step}
          transform={`rotate(${step * 23 / 40} 582 228)`}
          x1={step === 0 ? 2 : 30}
          x2={step === 0 ? 54 : major ? 47 : step % 5 === 0 ? 40 : 35}
          y1="228"
          y2="228"
          stroke={major ? "#F1F5F9" : "#78D5E3"}
        />
      );
    })}
  </svg>
));

function TariffBadges({ comp }: { comp: ComponentOriginItem }) {
  if (!comp.hs6Code && !comp.primaryTariffSource) return null;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-1 text-[10px] font-semibold leading-4">
      {comp.hs6Code && (
        <span className="rounded-full border border-[#38BDF8]/30 bg-[#081522] px-1.5 tabular-nums text-[#BAE6FD]">
          HS {comp.hs6Code}
        </span>
      )}
      {comp.primaryTariffSource === "verified_official" && (
        <span className="rounded-full border border-[#00F59B]/35 bg-[#00F59B]/10 px-1.5 text-[#00F59B]">
          Verified Official
        </span>
      )}
      {comp.primaryTariffSource === "inferred_estimate" && (
        <span className="rounded-full border border-[#94C5E8]/25 bg-[#0D1924] px-1.5 text-[#FDE68A]">
          Est. Rate
        </span>
      )}
    </span>
  );
}

function tariffLabel(value: number | undefined, source: ComponentOriginItem["primaryTariffSource"]) {
  if (value == null || !Number.isFinite(value)) return "—";
  return source === "verified_official" ? `${value}%` : `~${value}%`;
}

export function BlueprintWorkspace({
  supplyChain,
  loading = false,
  isCompact = false,
  paused = false,
  gyroRef,
  gyroEnabled = true,
  activeDragHub = null,
  hubOverrides = {},
  onOverridePartHub,
  externalPanelOpen = false,
  externalPanelSide = "left",
  onLocateOrigin,
  onPreviewAlternateOrigin,
  onAskAboutPart,
  productPicker,
  onOpenResearch,
}: {
  supplyChain: SupplyChainAnalysis | null;
  loading?: boolean;
  isCompact?: boolean;
  paused?: boolean;
  gyroRef?: React.MutableRefObject<GyroState>;
  gyroEnabled?: boolean;
  activeDragHub?: SpatialHubPreset | null;
  hubOverrides?: Record<string, ComponentHubOverride>;
  onOverridePartHub?: (partId: string, hubId: string) => void;
  externalPanelOpen?: boolean;
  externalPanelSide?: "left" | "right";
  onLocateOrigin: (jurisdictionId: string) => void;
  onPreviewAlternateOrigin?: (jurisdictionId: string) => void;
  onAskAboutPart: (question: string) => void;
  productPicker?: React.ReactNode;
  onOpenResearch?: () => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const resetView = useRef<(() => void) | null>(null);
  const [spinning, setSpinning] = useState(() =>
    typeof window !== "undefined" && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  );
  const spinningRef = useRef(spinning);
  spinningRef.current = spinning;
  const [finish, setFinish] = useState<Finish>("Technical");
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const [explodeFactor, setExplodeFactor] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [dropTargetPartId, setDropTargetPartId] = useState<string | null>(null);
  const [dropToast, setDropToast] = useState<{
    partName: string;
    hubId: string;
    hubName: string;
    tariffPct: number;
  } | null>(null);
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
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const gyroEnabledRef = useRef(gyroEnabled);
  gyroEnabledRef.current = gyroEnabled;
  const hoveredPartRef = useRef<string | null>(hoveredPartId);
  hoveredPartRef.current = hoveredPartId;
  const dropTargetRef = useRef<string | null>(dropTargetPartId);
  dropTargetRef.current = dropTargetPartId;
  const pickPartFnRef = useRef<((x: number, y: number) => string | null) | null>(
    null
  );
  const selectedIdRef = useRef<string | null>(
    inspectorOpen ? selectedId : null
  );
  selectedIdRef.current = inspectorOpen ? selectedId : null;

  const components: ComponentOriginItem[] = supplyChain?.components ?? [];
  const assemblySteps = supplyChain?.assemblySteps ?? [];
  const preset = supplyChain?.modelPreset ?? "procedural";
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
        // Procedural parts stack bottom-up. Preset catalogs list the top part first.
        const row = preset === "procedural" ? total - 1 - idx : idx;
        const y = Math.round(24 + (row / Math.max(1, total - 1)) * 44);
        const override = hubOverrides[c.id];
        const mode = hubModeByPart[c.id] ?? "primary";
        const codeId = override
          ? override.code
          : (mode === "alternate"
              ? c.alternateOriginId ?? c.primaryOriginId
              : c.primaryOriginId
            ).toUpperCase();
        return {
          id: c.id,
          label: c.component,
          code: codeId,
          side: idx % 2 === 0 ? ("right" as const) : ("left" as const),
          y: total === 1 ? 48 : y,
          overridden: Boolean(override),
          highMaterialRisk: c.rawMaterials.some((material) => material.riskLevel === "high"),
        };
      }),
    [components, hubModeByPart, hubOverrides, preset]
  );

  const calloutDefsRef = useRef(calloutDefs);
  calloutDefsRef.current = calloutDefs;

  const compsSignature = useMemo(
    () => `${preset}:${components.map((c) => `${c.id}:${c.component}:${c.shape}:${c.family}:${JSON.stringify(c.solids)}`).join("|")}`,
    [preset, components]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container || components.length === 0) return;

    const width = Math.max(300, container.clientWidth || 720);
    const height = Math.max(260, container.clientHeight || 560);

    const scene = new THREE.Scene();
    const keyLight = new THREE.DirectionalLight("#e1f5ff", 2.4);
    keyLight.position.set(3, 6, 4);
    const rimLight = new THREE.DirectionalLight("#67c6ff", 3.1);
    rimLight.position.set(-4, 2, -3);
    scene.add(new THREE.HemisphereLight("#c3e7ff", "#234964", 1.35), keyLight, rimLight);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => {
      if (motion.matches) setSpinning(false);
    };
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.9, 6.4);
    camera.lookAt(0, -0.1, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = .78;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
    } catch {
      return;
    }

    const clearStudio = lightStudio(scene, renderer);
    const model = buildBlueprintModel(preset, components);
    scene.add(model.root);
    motion.addEventListener("change", onMotionChange);
    const fitModel = () => {
      // Keep the schematic clear of the controls and panel edges in portrait.
      const widthFactor = preset === "ebike" ? 1.55 : 1.05;
      model.root.scale.setScalar(Math.min(0.9, camera.aspect / widthFactor, 3.38 / Math.max(1, components.length - 1)));
    };
    fitModel();
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    let dragMode: "none" | "orbit" | "pan" | "roll" = "none";
    let moved = 0;
    let prevX = 0;
    let prevY = 0;
    let rotY = 0.42;
    let rotX = 0.18;
    let rotZ = 0;
    let velY = 0;
    let velX = 0;
    let panX = 0;
    let panY = 0;
    let targetPanX = 0;
    let targetPanY = 0;
    let camZ = 6.4;

    const pickPart = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(model.hitObjects, false);
      return hits[0]?.object?.userData?.partId ?? null;
    };
    pickPartFnRef.current = pickPart;

    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      setSpinning(false);
      renderer.domElement.setPointerCapture(e.pointerId);
      const mod = e.ctrlKey || e.metaKey;
      if (e.button === 2 || (e.shiftKey && !mod)) {
        dragMode = "pan";
      } else if (mod && e.shiftKey) {
        dragMode = "roll";
      } else if (mod) {
        dragMode = "pan";
      } else {
        dragMode = "orbit";
      }
      moved = 0;
      velX = 0;
      velY = 0;
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onMove = (e: PointerEvent) => {
      if (!e.isPrimary || (dragMode === "none" && e.target !== renderer.domElement)) return;
      if (dragMode !== "none") {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        moved += Math.hypot(dx, dy);
        if (dragMode === "pan") {
          targetPanX = Math.max(-2.6, Math.min(2.6, targetPanX + dx * 0.0065));
          targetPanY = Math.max(-1.9, Math.min(1.9, targetPanY - dy * 0.0065));
        } else if (dragMode === "roll") {
          rotZ = Math.max(-1.1, Math.min(1.1, rotZ + dx * 0.009));
          rotX = Math.max(-0.95, Math.min(0.95, rotX + dy * 0.007));
        } else {
          rotY += dx * 0.009;
          rotX = Math.max(-0.95, Math.min(0.95, rotX + dy * 0.008));
          velY = dx * 0.0022;
          velX = dy * 0.0016;
        }
        prevX = e.clientX;
        prevY = e.clientY;
      } else {
        const hit = pickPart(e.clientX, e.clientY);
        renderer.domElement.style.cursor = hit ? "pointer" : "grab";
        if (hoveredPartRef.current !== hit) {
          setHoveredPartId(hit);
        }
      }
    };

    const inspectPart = (hit: string | null) => {
      if (hit) {
        setSelectedId(hit);
        setInspectorTab("parts");
      }
      setInspectorOpen(!!hit);
    };

    const onUp = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      if (dragMode !== "none" && moved < 6) {
        inspectPart(pickPart(e.clientX, e.clientY));
      }
      dragMode = "none";
    };

    const onDoubleClick = () => {
      rotY = 0.42;
      rotX = 0.18;
      rotZ = 0;
      velX = 0;
      velY = 0;
      targetPanX = 0;
      targetPanY = 0;
      camZ = 6.4;
    };

    resetView.current = onDoubleClick;
    const clearHover = () => setHoveredPartId(null);
    const cancelDrag = () => {
      dragMode = "none";
      clearHover();
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      // Allow horizontal Cmd/Ctrl+swipe to bubble up to SpatialCockpit view switching
      if (mod && !e.altKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.72) {
        return;
      }
      if (mod && e.altKey) return;
      e.preventDefault();
      if (mod || e.altKey) {
        setExplodeFactor((f) =>
          Math.max(0, Math.min(1.3, Number((f - e.deltaY * 0.0024).toFixed(2))))
        );
      } else if (e.shiftKey) {
        targetPanX = Math.max(-2.6, Math.min(2.6, targetPanX - e.deltaX * 0.004));
        targetPanY = Math.max(-1.9, Math.min(1.9, targetPanY + e.deltaY * 0.004));
      } else {
        camZ = Math.max(3.4, Math.min(10.8, camZ + e.deltaY * 0.0042));
      }
    };

    const dom = renderer.domElement;
    let heldPart: string | null = null;
    const unregister = registerTarget({
      id: "blueprint",
      label: "Blueprint",
      hit(x, y, element) {
        if (element !== dom || pausedRef.current || dragMode !== "none") return false;
        heldPart = pickPart(x, y);
        setSpinning(false);
        velX = velY = 0;
        return true;
      },
      getPart: () => heldPart,
      tap() { if (!pausedRef.current) inspectPart(heldPart); },
      reset() { if (!pausedRef.current) onDoubleClick(); },
      move({ dx, dy, scale, angle, depth, hands }) {
        if (pausedRef.current || dragMode !== "none") return;
        const clamp = THREE.MathUtils.clamp;
        camZ = clamp(camZ * Math.exp(-depth), 3.4, 10.8);
        if (hands === 2) {
          targetPanX = clamp(targetPanX + dx * 0.0065, -2.6, 2.6);
          targetPanY = clamp(targetPanY - dy * 0.0065, -1.9, 1.9);
          rotZ = clamp(rotZ - angle, -1.1, 1.1);
          // Log ratios make an equal spread and squeeze cancel, even from zero separation.
          if (scale > 0 && scale !== 1) {
            setExplodeFactor(f => clamp(f + Math.log2(scale), 0, 1.3));
          }
        } else {
          rotY += dx * 0.009;
          rotX = clamp(rotX + dy * 0.008, -0.95, 0.95);
        }
      },
    });
    dom.style.touchAction = "none";
    dom.style.cursor = "grab";
    dom.addEventListener("pointerleave", clearHover);
    dom.addEventListener("pointercancel", cancelDrag);
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("dblclick", onDoubleClick);
    dom.addEventListener("contextmenu", onContextMenu);
    dom.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let raf = 0;
    const tmpVec = new THREE.Vector3();
    const targetVec = new THREE.Vector3();

    let lastTime = performance.now();
    const animate = (time: number) => {
      const dt = Math.min(0.05, (time - lastTime) / 1000);
      lastTime = time;
      if (!pausedRef.current && !document.hidden) {
        if (dragMode === "none") {
          if (motion.matches) velX = velY = 0;
          if (spinningRef.current && !selectedIdRef.current && !hoveredPartRef.current && !dropTargetRef.current) {
            rotY += dt * 0.12;
          }
          rotY += velY;
          rotX = Math.max(-0.95, Math.min(0.95, rotX + velX));
          velY *= 0.92;
          velX *= 0.92;
          if (Math.abs(velY) < 0.0001) velY = 0;
          if (Math.abs(velX) < 0.0001) velX = 0;
        }
        panX += (targetPanX - panX) * 0.14;
        panY += (targetPanY - panY) * 0.14;

        const g = gyroEnabledRef.current && gyroRef?.current
          ? gyroRef.current
          : { x: 0, y: 0 };

        model.root.rotation.y = rotY + g.x * 0.16;
        model.root.rotation.x = rotX + g.y * 0.12;
        model.root.rotation.z += (rotZ - model.root.rotation.z) * 0.14;
        model.root.position.set(panX, panY, 0);
        camera.position.z += (camZ - camera.position.z) * 0.12;

        const factor = explodeRef.current;
        const focusId =
          dropTargetRef.current ||
          hoveredPartRef.current ||
          selectedIdRef.current;

        for (const p of model.parts) {
          targetVec.lerpVectors(p.restPos, p.explodePos, factor);
          p.group.position.lerp(targetVec, motion.matches ? 1 : 0.11);
          const isDrop = dropTargetRef.current === p.id;

          const targetScale = isDrop ? 1.12 : 1.0;
          p.group.scale.setScalar(
            p.group.scale.x + (targetScale - p.group.scale.x) * 0.16
          );
          renderPart(p, finishRef.current, focusId);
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
            const endX = def.side === "right" ? 84 : 16;
            const poly = svg.querySelector(`[data-bp-line="${CSS.escape(def.id)}"]`);
            const dot = svg.querySelector(`[data-bp-dot="${CSS.escape(def.id)}"]`);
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
      fitModel();
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      unregister();
      pickPartFnRef.current = null;
      resetView.current = null;
      motion.removeEventListener("change", onMotionChange);
      dom.removeEventListener("pointerleave", clearHover);
      dom.removeEventListener("pointercancel", cancelDrag);
      dom.remove();
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("dblclick", onDoubleClick);
      dom.removeEventListener("contextmenu", onContextMenu);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      clearStudio();
      model.dispose();
      renderer.dispose();
    };
  }, [compsSignature]);

  const activeOverride = activeComp ? hubOverrides[activeComp.id] ?? null : null;
  const highRiskCount = activeComp
    ? activeComp.rawMaterials.filter((m) => m.riskLevel === "high").length
    : 0;
  const riskPct = activeComp
    ? Math.round(
        (highRiskCount / Math.max(1, activeComp.rawMaterials.length)) * 100
      )
    : 0;
  const primaryTariff = activeComp?.primaryTariffPct;
  const altTariff = activeComp?.alternateTariffPct;
  const primaryRate = tariffLabel(primaryTariff, activeComp?.primaryTariffSource);
  const alternateRate = tariffLabel(altTariff, activeComp?.alternateTariffSource);
  const estimate = (value: number | undefined, unit: string) =>
    value != null && Number.isFinite(value) ? `~${value}${unit}` : "—";
  const tariffPct = activeOverride
    ? activeOverride.tariffPct
    : activeHubMode === "alternate"
    ? altTariff
    : primaryTariff;
  const activeOriginId = activeOverride
    ? activeOverride.hubId
    : activeComp
    ? activeHubMode === "alternate"
      ? activeComp.alternateOriginId ?? activeComp.primaryOriginId
      : activeComp.primaryOriginId
    : "cn";
  const activeOriginLabel = activeOverride
    ? activeOverride.hubName
    : activeComp
    ? activeHubMode === "alternate"
      ? activeComp.alternateOriginName
      : activeComp.primaryOriginName
    : "";

  const hoveredComp = hoveredPartId
    ? components.find((c) => c.id === hoveredPartId) ?? null
    : null;
  const hoveredOverride = hoveredComp ? hubOverrides[hoveredComp.id] ?? null : null;

  const applyDroppedHub = (partId: string, hubId: string) => {
    const part = components.find((c) => c.id === partId);
    if (!part) return;
    const ov = buildHubOverride(hubId);
    onOverridePartHub?.(partId, hubId);
    setSelectedId(partId);
    setDropToast({
      partName: part.component,
      hubId: ov.hubId,
      hubName: ov.hubName,
      tariffPct: ov.tariffPct,
    });
  };
  const tariffDelta = primaryTariff != null && altTariff != null
    ? Number((altTariff - primaryTariff).toFixed(2))
    : null;
  const transitDelta = activeComp?.primaryTransitDays != null && activeComp.alternateTransitDays != null
    ? activeComp.alternateTransitDays - activeComp.primaryTransitDays
    : null;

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
    <div className="fixed inset-0 bg-[#070A0E] pt-[54px] md:pl-[var(--workspace-rail-w,56px)] overflow-hidden">
      {/* Full-Screen 3D Blueprint Stage — Smoothly Pushes Aside When Floating Panel Opens */}
      <div
        onDragOver={(e) => {
          if (!activeDragHub && !e.dataTransfer.types.includes(SPATIAL_HUB_MIME)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          const hit = pickPartFnRef.current?.(e.clientX, e.clientY) ?? null;
          if (hit !== dropTargetPartId) setDropTargetPartId(hit);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDropTargetPartId(null);
        }}
        onDrop={(e) => {
          const hubId =
            e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
            activeDragHub?.id ||
            "";
          if (!hubId) return;
          e.preventDefault();
          const hit =
            pickPartFnRef.current?.(e.clientX, e.clientY) ??
            dropTargetPartId ??
            activeComp?.id ??
            components[0]?.id ??
            null;
          setDropTargetPartId(null);
          if (hit) applyDroppedHub(hit, hubId);
        }}
        style={{ background: "radial-gradient(ellipse at center, #0B1119 0%, #070A0E 100%)" }}
        className={`relative h-full overflow-hidden transition-all duration-300 motion-reduce:transition-none ease-out ${
          pushLeft ? "ml-[456px] xl:ml-[496px]" : ""
        } ${pushRight ? "mr-[456px] xl:mr-[496px]" : ""} ${
          pushCompactBottom ? "pb-[min(54vh,456px)]" : ""
        } ${pushCompactTop ? "pt-[min(54vh,456px)]" : ""}`}
      >
        <div className="relative h-full w-full @container">
        {stageScales}
        <div ref={mountRef} className="relative w-full h-full" />

        <div className="absolute top-3 left-3 right-3 pointer-events-none z-30 flex flex-col gap-2">
          {productPicker && <div className="flex flex-wrap items-start gap-2">{productPicker}</div>}
        {hoveredComp && !inspectorOpen && !dropTargetPartId && (
          <div data-blueprint-hover="true" className="pointer-events-none max-w-full self-start rounded-md border border-[#1E2936] bg-[#0E141C]/92 px-3.5 py-2 flex items-center gap-3 backdrop-blur-md fade-slide-in">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F1F5F9] truncate max-w-[220px]">
                {hoveredComp.component}
              </div>
              <div className="font-mono-code text-[10px] text-[#78D5E3]">
                {hoveredOverride
                  ? `${hoveredOverride.hubName} (Live)`
                  : hoveredComp.primaryOriginName}
              </div>
            </div>
            <div className="h-6 w-px bg-[#1E2936]" />
            <div className="font-mono-code text-xs font-semibold text-[#78D5E3]">
              {hoveredOverride
                ? estimate(hoveredOverride.tariffPct, "%")
                : tariffLabel(hoveredComp.primaryTariffPct, hoveredComp.primaryTariffSource)}
            </div>
            <div className="font-mono-code text-[11px] text-[#94A3B8]">
              {estimate(hoveredOverride ? hoveredOverride.transitDays : hoveredComp.primaryTransitDays, "d")}
            </div>
          </div>
        )}

        </div>
        {loading && (
          <div className="absolute inset-0 bg-[#070A0E]/70 backdrop-blur-sm flex items-center justify-center z-20">
            <div className="rounded-lg border border-[#1E2936] bg-[#0E141C]/92 px-4 py-3 text-xs font-semibold text-[#78D5E3] flex items-center gap-2.5">
              <span className="h-3.5 w-3.5 rounded-full border-2 border-[#78D5E3]/30 border-t-[#78D5E3] animate-spin" />
              <span>Generating live blueprint &amp; parts...</span>
            </div>
          </div>
        )}

        {!loading && (!supplyChain || supplyChain.components.length === 0) && (
          <div className="absolute inset-0 flex items-center justify-center z-20 px-4">
            <div className="max-w-md rounded-xl bg-[#0E141C]/92 border border-[#1E2936] p-8 text-center grid gap-4 justify-items-center">
              <div className="grid size-14 place-items-center rounded-2xl bg-[#78D5E3]/10 border border-[#1E2936] text-[#78D5E3]">
                <Box size={26} strokeWidth={1.5} />
              </div>
              <h2 className="text-xl font-semibold tracking-tight text-[#F1F5F9]">
                {supplyChain?.unavailable
                  ? `Live blueprint unavailable for ${supplyChain.productCategory}`
                  : "Explore a product in 3D"}
              </h2>
              <p className="m-0 text-sm text-slate-300 leading-relaxed">
                {supplyChain?.unavailable
                  ? supplyChain.errorMessage ||
                    "The live supply-chain model could not be reached right now — no placeholder parts are shown."
                  : "Research a product to explore its components, raw materials and sourcing hubs in 3D."}
              </p>
              {(supplyChain?.productCategory || onOpenResearch) && (
                <button
                  type="button"
                  onClick={() => {
                    if (supplyChain?.productCategory) {
                      onAskAboutPart(`Break down the physical parts, raw materials, and sourcing hubs for ${supplyChain.productCategory}`);
                    } else {
                      onOpenResearch?.();
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#78D5E3] text-[#070A0E] hover:bg-[#F1F5F9] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <MessageSquare size={15} />
                  {supplyChain?.productCategory ? "Research this product" : "Open Research Chat"}
                </button>
              )}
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
            const isSel = (inspectorOpen && activeComp?.id === c.id) || hoveredPartId === c.id || dropTargetPartId === c.id;
            return (
              <g key={c.id} color="#78D5E3" opacity={isSel ? 0.96 : 0.6}>
                <polyline
                  data-bp-line={c.id}
                  points="50,50 72,24 95,24"
                  fill="none"
                  stroke="currentColor"
                  vectorEffect="non-scaling-stroke"
                  strokeWidth={isSel ? 1.5 : 1}
                  strokeLinejoin="round"
                />
                <circle
                  data-bp-dot={c.id}
                  cx="50"
                  cy="50"
                  r="0.34"
                  fill="currentColor"
                />
              </g>
            );
          })}
        </svg>

        {/* Clickable & Drop-Target Callout Annotations (Hover to Preview Without Clicking) */}
        {calloutDefs.map((c, index) => {
          const isSel = inspectorOpen && activeComp?.id === c.id;
          const isDrop = dropTargetPartId === c.id;
          const isHov = hoveredPartId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onMouseEnter={() => setHoveredPartId(c.id)}
              onMouseLeave={() =>
                setHoveredPartId((prev) => (prev === c.id ? null : prev))
              }
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDropTargetPartId(c.id);
              }}
              onDragLeave={() =>
                setDropTargetPartId((prev) => (prev === c.id ? null : prev))
              }
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const hubId =
                  e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
                  activeDragHub?.id ||
                  "";
                setDropTargetPartId(null);
                if (hubId) applyDroppedHub(c.id, hubId);
              }}
              onClick={() => {
                setSelectedId(c.id);
                setInspectorTab("parts");
                setInspectorOpen(true);
              }}
              title={`${c.label} · ${c.code}${c.highMaterialRisk ? " · High-risk material" : ""}`}
              aria-pressed={isSel}
              style={{ top: `${c.y}%` }}
              className={`absolute ${
                c.side === "right"
                  ? "right-[3%] @3xl:right-[8%]"
                  : "left-[3%] @3xl:left-[8%]"
              } -translate-y-1/2 max-w-[27%] @lg:max-w-[30%] @3xl:max-w-[23%] flex items-center gap-1.5 px-2 py-1.5 rounded-md border bg-[#0E141C]/92 font-mono-code text-[11px] uppercase cursor-pointer transition-colors backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-[#78D5E3] ${
                isDrop
                  ? "border-[#78D5E3] text-[#78D5E3] ring-2 ring-[#78D5E3]/25"
                  : isSel || isHov
                  ? "border-[#78D5E3] text-[#78D5E3]"
                  : c.overridden
                  ? "border-[#78D5E3]/60 text-[#F1F5F9]"
                  : "border-[#1E2936] text-[#F1F5F9]"
              }`}
            >
              <span aria-hidden className="hidden @3xl:inline text-[#78D5E3]">[{String(index + 1).padStart(2, "0")}]</span>
              <span className="truncate">{c.label}</span>
              <span className="hidden @lg:inline shrink-0">· {c.code}</span>
              {c.highMaterialRisk && (
                <span className="shrink-0 rounded-sm bg-[#E53935] px-1 text-[10px] font-semibold leading-4 text-[#F1F5F9]">
                  <span className="sr-only">High material risk</span>
                  <span className="hidden @3xl:inline" aria-hidden>Risk</span>
                  <span className="@3xl:hidden" aria-hidden>!</span>
                </span>
              )}
            </button>
          );
        })}

        {/* Live Drop Confirmation Chip */}
        {dropToast && (
          <div className="absolute top-[62px] left-1/2 -translate-x-1/2 z-30 rounded-[10px] border border-[#78D5E3]/55 bg-[#0E141C]/92 backdrop-blur-md px-3.5 py-2 flex items-center gap-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.7)] fade-slide-in">
            <span className="text-xs font-semibold text-[#F1F5F9]">
              {dropToast.partName} →{" "}
              <span className="text-[#78D5E3]">{dropToast.hubName}</span>
            </span>
            <span className="font-mono-code text-[11px] text-[#78D5E3]">
              ~{dropToast.tariffPct}%
            </span>
            {onPreviewAlternateOrigin && (
              <button
                type="button"
                onClick={() => {
                  onPreviewAlternateOrigin(dropToast.hubId);
                  setDropToast(null);
                }}
                className="px-2 py-0.5 rounded-[6px] border border-[#1E2936] bg-[#0E141C] text-[#78D5E3] text-[10px] font-semibold cursor-pointer hover:border-[#78D5E3]"
              >
                Preview Globe
              </button>
            )}
            <button
              type="button"
              onClick={() => setDropToast(null)}
              className="text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
            >
              ×
            </button>
          </div>
        )}

        {components.length > 0 && (
          <>
            <div className="pointer-events-none absolute top-16 right-5 hidden @4xl:block">
              <p className="m-0 text-[10px] uppercase font-mono-code tracking-[.18em] text-[#78D5E3]">
                {preset === "procedural" ? "Schematic" : "Blueprint"} · {components.length} {components.length === 1 ? "part" : "parts"}
              </p>

            </div>

            <div className="absolute bottom-[120px] md:bottom-14 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 w-[96%] pointer-events-none">
              <p className="hidden @2xl:block m-0 rounded-md bg-[#070A0E]/80 px-2 py-1 text-xs text-[#F1F5F9]/80">
                Drag to orbit · Shift + drag to pan · Scroll to zoom · Select a part to inspect
              </p>
              <div role="group" aria-label="Blueprint controls" className="pointer-events-auto flex max-w-full flex-col @2xl:flex-row @2xl:flex-wrap items-center justify-center gap-1 rounded-xl border border-[#1E2936] bg-[#0E141C]/92 p-1.5 text-[#F1F5F9] shadow-lg backdrop-blur-md [&_button]:cursor-pointer [&_button:focus-visible]:outline-[#78D5E3]">
                <div role="group" aria-label="Render style" className="flex items-center rounded-lg border border-[#1E2936] bg-[#070A0E]/60 p-0.5">
                  {finishes.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={finish === mode}
                      onClick={() => setFinish(mode)}
                      className="h-8 rounded-md px-2 text-xs text-[#94A3B8] hover:text-[#F1F5F9] aria-pressed:bg-[#1E2936] aria-pressed:text-[#78D5E3]"
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <span aria-hidden className="mx-2 hidden h-5 w-px bg-[#1E2936] @3xl:block" />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Exploded view"
                    aria-pressed={explodeFactor > 0}
                    onClick={() => setExplodeFactor(v => v > 0 ? 0 : 1)}
                    className="flex h-10 items-center gap-2 rounded-md px-2 text-xs font-medium hover:bg-[#1E2936] aria-pressed:text-[#78D5E3]"
                  >
                    <Expand size={15} />
                    <span>{explodeFactor > 0 ? "Exploded" : "Assembled"}</span>
                  </button>
                  <input
                    aria-label="Part separation"
                    aria-valuetext={`${Math.round(explodeFactor * 100)}%`}
                    type="range"
                    min="0"
                    max="1.3"
                    step="0.01"
                    value={explodeFactor}
                    onChange={e => setExplodeFactor(e.currentTarget.valueAsNumber)}
                    className="hidden @lg:block mx-2 h-1 w-20 cursor-pointer accent-[#78D5E3] @3xl:w-24"
                  />
                  <button
                    type="button"
                    title={spinning ? "Pause rotation" : "Start rotation"}
                    aria-label="Auto-rotate"
                    aria-pressed={spinning}
                    className="grid size-10 shrink-0 place-items-center rounded-md hover:bg-[#1E2936] aria-pressed:text-[#78D5E3]"
                    onClick={() => setSpinning(v => !v)}
                  >
                    {spinning ? <Pause size={16} /> : <Play size={16} />}
                  </button>
                  <button
                    type="button"
                    title="Reset view"
                    aria-label="Reset view"
                    className="grid size-10 shrink-0 place-items-center rounded-md hover:bg-[#1E2936]"
                    onClick={() => {
                      setSpinning(false);
                      resetView.current?.();
                    }}
                  >
                    <RotateCcw size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Assembly (${assemblySteps.length})`}
                    aria-pressed={inspectorOpen && inspectorTab === "assembly"}
                    onClick={() => {
                      if (inspectorOpen && inspectorTab === "assembly") {
                        setInspectorOpen(false);
                      } else {
                        setInspectorTab("assembly");
                        setInspectorOpen(true);
                      }
                    }}
                    className="flex h-10 items-center gap-1.5 rounded-md border border-[#1E2936] px-2 text-xs font-medium transition-colors hover:bg-[#1E2936] aria-pressed:border-[#78D5E3]/60 aria-pressed:text-[#78D5E3]"
                  >
                    <Wrench size={15} />
                    <span className="hidden @3xl:inline whitespace-nowrap">Assembly ({assemblySteps.length})</span>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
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
            <div className="flex-1 overflow-y-auto p-3.5">
              <div className="spatial-focus-inner grid gap-3.5 content-start">
              {/* Compact Part Switcher Pills */}
              <div className="flex flex-wrap gap-1.5">
                {components.map((comp) => {
                  const isSel = activeComp?.id === comp.id;
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => setSelectedId(comp.id)}
                      aria-pressed={isSel}
                      className={`flex min-w-0 max-w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2.5 py-1.5 rounded-[7px] border text-left text-[11px] font-semibold cursor-pointer transition-colors ${
                        isSel
                          ? "border-[#00F59B]/60 bg-[#00F59B]/14 text-[#00F59B]"
                          : "border-[#94C5E8]/18 bg-[#0D1924]/70 text-[#BDD0E0] hover:border-[#38BDF8]/45"
                      }`}
                    >
                      <span className="[overflow-wrap:anywhere]">{comp.component}</span>
                      <TariffBadges comp={comp} />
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
                      value={tariffPct ?? 0}
                      max={35}
                      displayValue={activeOverride ? estimate(tariffPct, "%") : activeHubMode === "alternate" ? alternateRate : primaryRate}
                      label="Tariff rate"
                      tone={tariffPct == null ? "cyan" : tariffPct >= 20 ? "warn" : "accent"}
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
                    {activeOverride
                      ? `${activeOverride.hubName} — ${activeOverride.note}`
                      : activeComp.whereToSource}
                  </div>
                </div>

                {/* Clickable Primary vs Alternate Sourcing Switcher + Live Diff */}
                <div className="grid gap-2">
                  {(activeComp.hs6Code || activeComp.primaryTariffSource) && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#C2D6E6]">
                      Primary tariff
                      <TariffBadges comp={activeComp} />
                    </div>
                  )}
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
                          {primaryRate}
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
                          {alternateRate}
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

                  {activeComp.tariffCitation && (
                    <p className="m-0 border-l-2 border-[#38BDF8]/50 pl-2 text-[11px] leading-relaxed text-[#C2D6E6] [overflow-wrap:anywhere]">
                      <span className="font-semibold text-[#7DD3FC]">Tariff source · </span>
                      {activeComp.tariffCitation}
                    </p>
                  )}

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
                          <span className="text-[#90A8BC]">Tariff rate</span>
                          <div className="flex items-center gap-2 font-mono-code">
                            <span className="text-[#EBF4FA]">
                              {primaryRate} → {alternateRate}
                            </span>
                            {tariffDelta != null && (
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
                                  ? `${tariffDelta} pp`
                                  : tariffDelta > 0
                                  ? `+${tariffDelta} pp`
                                  : "Same"}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-[6px] bg-[#04080B]/70 px-2.5 py-1.5">
                          <span className="text-[#90A8BC]">Est. transit</span>
                          <div className="flex items-center gap-2 font-mono-code">
                            <span className="text-[#EBF4FA]">
                              {estimate(activeComp.primaryTransitDays, "d")} → {estimate(activeComp.alternateTransitDays, "d")}
                            </span>
                            {transitDelta != null && (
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
                            )}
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
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-3.5">
            <div className="spatial-focus-inner grid gap-2.5 content-start">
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

            {(supplyChain?.hubComparisons ?? []).length > 0 && (
              <div className="mt-2 pt-3 border-t border-[#94C5E8]/15 grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#EBF4FA]">
                    5-Pillar Hub Recommendations
                  </span>
                  {supplyChain?.hubComparisons?.[0]?.destinationName && (
                    <span className="font-mono-code text-[10px] text-[#7DD3FC]">
                      to {supplyChain.hubComparisons[0].destinationName}
                    </span>
                  )}
                </div>
                {(supplyChain?.hubComparisons ?? []).map((hub) => (
                  <div
                    key={hub.id}
                    className="rounded-[9px] border border-[#94C5E8]/18 bg-[#0D1924]/80 p-2.5 grid gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onLocateOrigin(hub.jurisdictionId)}
                        className="text-xs font-semibold text-[#EBF4FA] hover:text-[#00F59B] cursor-pointer text-left truncate"
                      >
                        {hub.name}
                      </button>
                      <span className="font-mono-code text-[11px] font-semibold text-[#00F59B] shrink-0">
                        {hub.overallScore}/100 · ~{hub.estimatedTariffPct}% · ~{hub.transitDaysToDestination ?? hub.transitDaysToUs}d
                      </span>
                    </div>
                    <p className="m-0 text-[11px] text-[#C2D6E6] leading-relaxed">
                      {hub.tradeoff}
                    </p>
                    <div className="flex flex-wrap gap-1 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-[#081522] border border-[#38BDF8]/30 text-[#BAE6FD]">
                        Legal {hub.regulatoryEase}/100
                      </span>
                      {typeof hub.esgRiskScore === "number" && (
                        <span className="px-1.5 py-0.5 rounded bg-[#081522] border border-[#00F59B]/30 text-[#6CE6C2]">
                          ESG {hub.esgRiskScore}/100
                        </span>
                      )}
                      {typeof hub.geopoliticalRiskScore === "number" && (
                        <span className="px-1.5 py-0.5 rounded bg-[#081522] border border-[#F59E0B]/30 text-[#FDE68A]">
                          Geo {hub.geopoliticalRiskScore}/100
                        </span>
                      )}
                      {hub.sanctionsExposure && (
                        <span className="px-1.5 py-0.5 rounded bg-[#081522] border border-[#94C5E8]/25 text-[#C2D6E6]">
                          Sanctions: {hub.sanctionsExposure}
                        </span>
                      )}
                    </div>
                    {(hub.legalNotes || hub.esgNotes || hub.geopoliticalNotes) && (
                      <div className="text-[11px] text-[#90A8BC] grid gap-0.5 leading-snug pt-0.5">
                        {hub.legalNotes && <div><b className="text-[#BAE6FD]">Legal:</b> {hub.legalNotes}</div>}
                        {hub.esgNotes && <div><b className="text-[#6CE6C2]">ESG:</b> {hub.esgNotes}</div>}
                        {hub.geopoliticalNotes && <div><b className="text-[#FDE68A]">Geopolitics:</b> {hub.geopoliticalNotes}</div>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>
        )}
        </SpatialPanelHost>
      )}
    </div>
  );
}
