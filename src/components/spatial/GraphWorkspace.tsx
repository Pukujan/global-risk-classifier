import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { registerTarget } from "../../hands/targets.js";
import { MapPin, MessageSquare, Network, RotateCcw, Pause, Play, ChevronRight, ExternalLink, SlidersHorizontal } from "lucide-react";
import { getJurisdictionPortals } from "../../lib/sourceCatalog.js";
import type { JurisdictionSummary, RouteStop, RouteStopRole } from "../../../server/types.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { LocationAnalyticsItem } from "../FullScreenGlobe.js";
import type { GyroState } from "./useGyroscope.js";
import { MultiChain2DGraph } from "./MultiChain2DGraph.js";
import {
  buildHubOverride,
  SPATIAL_HUB_MIME,
  type ComponentHubOverride,
  type SpatialHubPreset,
} from "./hubCatalog.js";
import {
  Disclosure,
  Readout,
  SpatialPanelHost,
  type PanelPlacement,
} from "./Instruments.js";

type GraphLayerFilter = "all" | "route" | "parts" | "materials";

interface GraphNode {
  id: string;
  label: string;
  kind: "core" | "component" | "material" | "route" | "preview";
  originId?: string;
  originName?: string;
  roleLabel?: string;
  routeRole?: RouteStopRole;
  score?: number;
  tariffPct?: number;
  risk?: string;
  transitDays?: number;
  note: string;
  pos: THREE.Vector3;
  color: string;
}

export function GraphWorkspace({
  supplyChain,
  routeStops,
  previewStops,
  byId,
  metricsById,
  isCompact = false,
  paused = false,
  gyroRef,
  gyroEnabled = true,
  activeDragHub = null,
  hubOverrides = {},
  onOverridePartHub,
  onDropHubOnRoute,
  externalPanelOpen = false,
  externalPanelSide = "left",
  externalPanelIsCorner = false,
  preferredViewMode = null,
  onLocateOrigin,
  productPicker,
  loading,
  onOpenResearch,
  onAskAboutNode,
  onInspectorOpenChange,
}: {
  supplyChain: SupplyChainAnalysis | null;
  routeStops: RouteStop[];
  previewStops: RouteStop[] | null;
  byId: Map<string, JurisdictionSummary>;
  metricsById?: Map<string, LocationAnalyticsItem>;
  isCompact?: boolean;
  paused?: boolean;
  gyroRef?: React.MutableRefObject<GyroState>;
  gyroEnabled?: boolean;
  activeDragHub?: SpatialHubPreset | null;
  hubOverrides?: Record<string, ComponentHubOverride>;
  onOverridePartHub?: (partId: string, hubId: string) => void;
  onDropHubOnRoute?: (hubId: string, role: RouteStopRole) => void;
  externalPanelOpen?: boolean;
  externalPanelSide?: "left" | "right";
  externalPanelIsCorner?: boolean;
  preferredViewMode?: { mode: "3d" | "2d"; seq: number } | null;
  onLocateOrigin: (jurisdictionId: string) => void;
  loading?: boolean;
  productPicker?: React.ReactNode;
  onOpenResearch: () => void;
  onAskAboutNode: (question: string) => void;
  onInspectorOpenChange?: (open: boolean) => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelsLayerRef = useRef<HTMLDivElement | null>(null);
  const pickNodeFnRef = useRef<((x: number, y: number) => string | null) | null>(
    null
  );

  const resetView = useRef<(() => void) | null>(null);
  const [orbiting, setOrbiting] = useState(
    () => typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const orbitingRef = useRef(orbiting);
  orbitingRef.current = orbiting;
  const hasNetwork = Boolean(supplyChain?.components.length || routeStops.length || previewStops?.length);
  const [selectedId, setSelectedId] = useState<string>("node-core");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dropNotice, setDropNotice] = useState<string | null>(null);
  const [graphViewMode, setGraphViewMode] = useState<"3d" | "2d">("3d");
  const [layerFilter, setLayerFilter] = useState<GraphLayerFilter>("all");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement | null>(null);
  const [inspectorFullscreenDefault, setInspectorFullscreenDefault] =
    useState(false);
  const [inspectorSide, setInspectorSide] = useState<"left" | "right">("right");
  const [mobileEdge, setMobileEdge] = useState<"bottom" | "top">("bottom");

  useEffect(() => {
    if (!preferredViewMode) return;
    setGraphViewMode(preferredViewMode.mode);
  }, [preferredViewMode?.seq, preferredViewMode?.mode]);

  const pausedRef = useRef(paused);
  pausedRef.current = paused || graphViewMode !== "3d" || !hasNetwork;
  const gyroEnabledRef = useRef(gyroEnabled);
  gyroEnabledRef.current = gyroEnabled;
  const hoveredIdRef = useRef<string | null>(hoveredId);
  hoveredIdRef.current = hoveredId;
  const dropTargetRef = useRef<string | null>(dropTargetId);
  dropTargetRef.current = dropTargetId;
  const selectedIdRef = useRef<string | null>(
    inspectorOpen ? selectedId : null
  );
  selectedIdRef.current = inspectorOpen ? selectedId : null;

  useEffect(() => {
    if (!externalPanelOpen) return;
    if (isCompact) {
      setInspectorOpen(false);
    } else if (inspectorSide === externalPanelSide) {
      setInspectorSide(externalPanelSide === "left" ? "right" : "left");
    }
  }, [externalPanelOpen, externalPanelSide, isCompact, inspectorSide]);

  useEffect(() => {
    if (!inspectorOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInspectorOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspectorOpen]);

  const { nodes, edges } = useMemo(() => {
    const list: GraphNode[] = [];
    const links: Array<[string, string]> = [];
    const prodName = supplyChain?.productCategory ?? "Product";


    list.push({
      id: "node-core",
      label: prodName,
      kind: "core",
      note: supplyChain?.recommendedSummary ?? "Central product supply network",
      pos: new THREE.Vector3(0, 0, 0),
      color: "#EBF4FA",
    });

    const showParts = layerFilter === "all" || layerFilter === "parts" || layerFilter === "materials";
    const showMaterials = layerFilter === "all" || layerFilter === "materials";
    const showRoutes = layerFilter === "all" || layerFilter === "route";

    // Ring 1: Live Parts & Ring 2: Raw Materials (wider spacing to prevent clutter)
    const comps = showParts ? supplyChain?.components ?? [] : [];
    comps.forEach((c, i) => {
      const angle = (i / Math.max(1, comps.length)) * Math.PI * 2;
      const override = hubOverrides[c.id];
      const highCount = c.rawMaterials.filter((m) => m.riskLevel === "high").length;
      const originId = override ? override.hubId : c.primaryOriginId;
      const originName = override ? `${override.hubName} (Live)` : c.whereToSource;
      const tariff = override
        ? override.tariffPct
        : c.primaryTariffPct;

      list.push({
        id: c.id,
        label: override ? `${c.component} [${override.code}]` : c.component,
        kind: "component",
        originId,
        originName,
        risk: c.rawMaterials.length ? `${highCount} of ${c.rawMaterials.length} high risk` : undefined,
        tariffPct: tariff,
        transitDays: override ? override.transitDays : c.primaryTransitDays,
        note: override
          ? `${override.hubName}: ${override.note}`
          : `${c.whereToSource}. ${c.tariffNote}.`,
        pos: new THREE.Vector3(
          Math.cos(angle) * 2.25,
          0.65 + 0.35 * Math.sin(angle * 2),
          Math.sin(angle) * 2.25
        ),
        color: override ? "#78D5E3" : "#38BDF8",
      });
      links.push(["node-core", c.id]);

      if (showMaterials) {
        c.rawMaterials.slice(0, 2).forEach((m, mIdx) => {
          const mAngle = angle + (mIdx === 0 ? -0.42 : 0.42);
          const mId = `${c.id}-m-${mIdx}`;
          list.push({
            id: mId,
            label: m.name,
            kind: "material",
            originId: m.originId,
            originName: m.origin,
            risk: m.riskLevel,
            note: `Raw input sourced primarily from ${m.origin} (${m.riskLevel} concentration risk).`,
            pos: new THREE.Vector3(
              Math.cos(mAngle) * 3.85,
              mIdx === 0 ? 1.45 : 0.2,
              Math.sin(mAngle) * 3.85
            ),
            color: m.riskLevel === "high" ? "#FB7185" : m.riskLevel === "medium" ? "#FBBF24" : "#5EEAD4",
          });
          links.push([c.id, mId]);
        });
      }
    });

    // Ring 3 (Lower Orbital Plane): Active Route Stops
    if (showRoutes) {
      const activeSet =
        previewStops && previewStops.length > 0 ? previewStops : routeStops;
      const isPreviewMode = Boolean(previewStops && previewStops.length > 0);
      const hubByJurisdiction = new Map(
        (supplyChain?.hubComparisons ?? []).map((h) => [h.jurisdictionId, h])
      );

      activeSet.forEach((stop, idx) => {
        const loc = byId.get(stop.id);
        const hub = hubByJurisdiction.get(stop.id);
        const shortName = loc?.name.split(",")[0] ?? stop.id.toUpperCase();
        const angle = (idx / Math.max(1, activeSet.length)) * Math.PI * 2 + 0.55;
        const roleLabel =
          stop.role === "origin"
            ? "Source / Made here"
            : stop.role === "assemble"
            ? "Assemble here"
            : stop.role === "transit"
            ? "Transit hub"
            : stop.role === "use"
            ? "Use / Operate here"
            : "Sell market";
        const shortRole =
          stop.role === "origin"
            ? "Made"
            : stop.role === "assemble"
            ? "Assemble"
            : stop.role === "transit"
            ? "Transit"
            : stop.role === "use"
            ? "Use"
            : "Sell";
        const nodeId = `route-${stop.id}-${idx}`;
        list.push({
          id: nodeId,
          label: `${shortName} (${shortRole})`,
          kind: isPreviewMode ? "preview" : "route",
          originId: stop.id,
          originName: loc?.name ?? shortName,
          roleLabel,
          routeRole: stop.role,
          score: hub?.overallScore,
          tariffPct: hub?.estimatedTariffPct,
          transitDays: hub ? (hub.transitDaysToDestination ?? hub.transitDaysToUs) : undefined,
          note:
            hub?.tradeoff ??
            `${shortName} is active in your ${
              isPreviewMode ? "previewed" : "current"
            } route as ${roleLabel}.`,
          pos: new THREE.Vector3(
            Math.cos(angle) * 2.95,
            -1.65,
            Math.sin(angle) * 2.95
          ),
          color: isPreviewMode
            ? "#F59E0B"
            : stop.role === "origin"
            ? "#38BDF8"
            : stop.role === "assemble"
            ? "#818CF8"
            : stop.role === "transit"
            ? "#F59E0B"
            : stop.role === "use"
            ? "#34D399"
            : "#78D5E3",
        });
        links.push(["node-core", nodeId]);
        if (idx > 0) {
          links.push([`route-${activeSet[idx - 1].id}-${idx - 1}`, nodeId]);
        }
      });
    }

    return { nodes: list, edges: links };
  }, [supplyChain, routeStops, previewStops, byId, hubOverrides, layerFilter]);

  const adjacencyMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const [a, b] of edges) {
      if (!map.has(a)) map.set(a, new Set());
      if (!map.has(b)) map.set(b, new Set());
      map.get(a)!.add(b);
      map.get(b)!.add(a);
    }
    return map;
  }, [edges]);
  const adjacencyRef = useRef(adjacencyMap);
  adjacencyRef.current = adjacencyMap;

  useEffect(() => {
    if (!hasNetwork) setInspectorOpen(false);
    if (!nodes.some((n) => n.id === selectedId)) {
      setSelectedId("node-core");
    }
  }, [nodes, selectedId, hasNetwork]);

  const activeNode =
    nodes.find((n) => n.id === selectedId) ?? nodes[0] ?? null;
  const hasActiveNode = Boolean(activeNode);

  const onInspectorOpenChangeRef = useRef(onInspectorOpenChange);
  onInspectorOpenChangeRef.current = onInspectorOpenChange;

  useEffect(() => {
    onInspectorOpenChangeRef.current?.(hasNetwork && inspectorOpen && hasActiveNode);
  }, [hasNetwork, inspectorOpen, hasActiveNode]);

  useEffect(() => {
    return () => {
      onInspectorOpenChangeRef.current?.(false);
    };
  }, []);

  useEffect(() => {
    if (!filtersOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setFiltersOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [filtersOpen]);

  useEffect(() => {
    if (graphViewMode !== "3d" || !hasNetwork) setFiltersOpen(false);
  }, [graphViewMode, hasNetwork]);
  const hoveredNode = hoveredId
    ? nodes.find((n) => n.id === hoveredId) ?? null
    : null;

  const connectedNodes = useMemo(() => {
    if (!activeNode) return [];
    const byNode = new Map(nodes.map((n) => [n.id, n]));
    const neighborIds = adjacencyMap.get(activeNode.id) ?? new Set<string>();
    return Array.from(neighborIds)
      .map((id) => byNode.get(id))
      .filter((n): n is GraphNode => Boolean(n));
  }, [activeNode, nodes, adjacencyMap]);

  const applyHubDrop = (nodeId: string | null, hubId: string) => {
    const targetNode = nodeId ? nodes.find((n) => n.id === nodeId) ?? null : null;
    const ov = buildHubOverride(hubId);

    if (targetNode && targetNode.kind === "component") {
      onOverridePartHub?.(targetNode.id, hubId);
      setDropNotice(`${targetNode.label.split("[")[0].trim()} → ${ov.hubName} (~${ov.tariffPct}%)`);
    } else if (targetNode && (targetNode.kind === "route" || targetNode.kind === "preview")) {
      onDropHubOnRoute?.(hubId, targetNode.routeRole ?? "transit");
      setDropNotice(`Route updated with ${ov.hubName}`);
    } else {
      onDropHubOnRoute?.(hubId, "origin");
      setDropNotice(`Added ${ov.hubName} to active route`);
    }
    window.setTimeout(() => setDropNotice(null), 2600);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !hasNetwork) return;

    const width = Math.max(300, container.clientWidth || 760);
    const height = Math.max(260, container.clientHeight || 560);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 140);
    camera.position.set(0, 1.0, 9.6);
    camera.lookAt(0, 0, 0);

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

    const root = new THREE.Group();
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const hitMeshes: THREE.Mesh[] = [];
    const orbitRings: Array<{ mesh: THREE.Mesh; baseRadius: number }> = [];
    const nodeMeshes = new Map<
      string,
      { mesh: THREE.Mesh; halo: THREE.Mesh; hit: THREE.Mesh; basePos: THREE.Vector3 }
    >();
    scene.add(new THREE.HemisphereLight("#C6EBFF", "#162F50", 1.45));
    const key = new THREE.DirectionalLight("#F0FAFF", 2.5);
    key.position.set(-4, 6, 4);
    const rim = new THREE.DirectionalLight("#80DFFF", 3.2);
    rim.position.set(4, 2, -3);
    scene.add(key, rim);

    for (const [r, y, kind] of [
      [2.25, 0.65, "component"],
      [3.85, 0.8, "material"],
      [2.95, -1.65, "route"],
    ] as const) {
      if (!nodes.some(n => n.kind === kind || (kind === "route" && n.kind === "preview"))) continue;
      const rg = new THREE.TorusGeometry(r, 0.013, 6, 88);
      const rm = new THREE.MeshBasicMaterial({
        color: y < 0 ? "#78D5E3" : "#38BDF8",
        transparent: true,
        opacity: 0.16,
      });
      geos.push(rg);
      mats.push(rm);
      const ring = new THREE.Mesh(rg, rm);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      orbitRings.push({ mesh: ring, baseRadius: r });
      root.add(ring);
    }

    for (const node of nodes) {
      const radius =
        node.kind === "core"
          ? 0.44
          : node.kind === "component" ||
            node.kind === "route" ||
            node.kind === "preview"
          ? 0.27
          : 0.18;
      const geo = node.kind === "material"
        ? new THREE.OctahedronGeometry(radius * 1.2)
        : new THREE.IcosahedronGeometry(radius, node.kind === "component" ? 1 : 3);
      const mat = new THREE.MeshStandardMaterial({
        color: node.color,
        emissive: node.color,
        emissiveIntensity: 0.12,
        roughness: 0.32,
        metalness: 0.25,
        flatShading: node.kind === "component" || node.kind === "material",
        transparent: true,
        opacity: 0.92,
      });
      geos.push(geo);
      mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(node.pos);
      root.add(mesh);

      const hitGeo = new THREE.SphereGeometry(radius * 2.15, 10, 10);
      const hitMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      geos.push(hitGeo);
      mats.push(hitMat);
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.position.copy(node.pos);
      hit.userData.nodeId = node.id;
      hitMeshes.push(hit);
      hit.visible = false;
      root.add(hit);

      const ringGeo = new THREE.TorusGeometry(radius * 1.5, 0.018, 6, 28);
      const ringMat = new THREE.MeshBasicMaterial({
        color: node.color,
        transparent: true,
        opacity: 0.45,
      });
      geos.push(ringGeo);
      mats.push(ringMat);
      const halo = new THREE.Mesh(ringGeo, ringMat);
      halo.position.copy(node.pos);
      halo.rotation.x = Math.PI / 2;
      root.add(halo);

      nodeMeshes.set(node.id, {
        mesh,
        halo,
        hit,
        basePos: node.pos.clone(),
      });
    }

    const linePositions = new Float32Array(edges.length * 6);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(linePositions, 3)
    );
    const edgeColors = new THREE.BufferAttribute(new Float32Array(edges.length * 6), 3);
    lineGeo.setAttribute("color", edgeColors);
    const link = new THREE.Color("#87CAFF");
    const activeLink = new THREE.Color("#5FFFD0");
    const dimLink = new THREE.Color("#32475A");
    let lastFocus: string | null | undefined;
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      opacity: 0.54,
    });
    geos.push(lineGeo);
    mats.push(lineMat);
    const edgeLines = new THREE.LineSegments(lineGeo, lineMat);
    root.add(edgeLines);

    scene.add(root);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    let dragMode: "none" | "orbit" | "pan" | "roll" = "none";
    let moved = 0;
    let prevX = 0;
    let prevY = 0;
    let rotY = 0.4;
    let rotX = 0.22;
    let rotZ = 0;
    let velY = 0;
    let velX = 0;
    let panX = 0;
    let panY = 0;
    let targetPanX = 0;
    let targetPanY = 0;
    let ringSpread = 1.0;
    let targetRingSpread = 1.0;
    const fitDistance = () => Math.max(9.6, 11.2 / camera.aspect);
    let camZ = fitDistance();
    camera.position.z = camZ;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => setOrbiting(!motion.matches);
    motion.addEventListener("change", onMotionChange);

    const pickNode = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      return hits[0]?.object?.userData?.nodeId ?? null;
    };
    pickNodeFnRef.current = pickNode;

    const onDown = (e: PointerEvent) => {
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
      if (dragMode !== "none") {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        moved += Math.hypot(dx, dy);
        if (dragMode === "pan") {
          targetPanX = Math.max(-3.6, Math.min(3.6, targetPanX + dx * 0.008));
          targetPanY = Math.max(-2.6, Math.min(2.6, targetPanY - dy * 0.008));
        } else if (dragMode === "roll") {
          rotZ = Math.max(-1.1, Math.min(1.1, rotZ + dx * 0.009));
          rotX = Math.max(-1.05, Math.min(1.05, rotX + dy * 0.007));
        } else {
          rotY += dx * 0.009;
          rotX = Math.max(-1.05, Math.min(1.05, rotX + dy * 0.008));
          velY = dx * 0.0022;
          velX = dy * 0.0015;
        }
        prevX = e.clientX;
        prevY = e.clientY;
      } else if (e.target === renderer.domElement && !pausedRef.current) {
        const hit = pickNode(e.clientX, e.clientY);
        renderer.domElement.style.cursor = hit ? "pointer" : "grab";
        if (hoveredIdRef.current !== hit) {
          setHoveredId(hit);
        }
      }
    };

    const inspectNode = (hit: string | null) => {
      if (hit) setSelectedId(hit);
      setInspectorFullscreenDefault(false);
      setInspectorOpen(!!hit);
    };

    const onUp = (e: PointerEvent) => {
      if (dragMode !== "none" && moved < 6) {
        inspectNode(pickNode(e.clientX, e.clientY));
      }
      dragMode = "none";
    };

    const onDoubleClick = () => {
      rotY = 0.4;
      rotX = 0.22;
      rotZ = 0;
      velX = 0;
      velY = 0;
      targetPanX = 0;
      targetPanY = 0;
      targetRingSpread = 1.0;
      camZ = fitDistance();
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onWheel = (e: WheelEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      // Allow horizontal Cmd/Ctrl+swipe to bubble to SpatialCockpit view switcher
      if (mod && !e.altKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.72) {
        return;
      }
      if (mod && e.altKey) return;
      e.preventDefault();
      if (mod || e.altKey) {
        // Cmd/Ctrl+scroll / pinch expands or tightens the 3D orbital rings!
        targetRingSpread = Math.max(
          0.72,
          Math.min(1.88, targetRingSpread - e.deltaY * 0.0024)
        );
      } else if (e.shiftKey) {
        targetPanX = Math.max(-3.6, Math.min(3.6, targetPanX - e.deltaX * 0.005));
        targetPanY = Math.max(-2.6, Math.min(2.6, targetPanY + e.deltaY * 0.005));
      } else {
        camZ = Math.max(4.4, Math.min(fitDistance() * 1.8, camZ + e.deltaY * 0.0055));
      }
    };

    resetView.current = onDoubleClick;
    const dom = renderer.domElement;
    let heldNode: GraphNode | undefined;
    const unregister = registerTarget({
      id: "graph",
      label: "Supply network",
      hit(x, y, element) {
        if (element !== dom || pausedRef.current || dragMode !== "none") return false;
        const id = pickNode(x, y);
        heldNode = nodes.find(n => n.id === id);
        setOrbiting(false);
        velX = velY = 0;
        return true;
      },
      getPart: () => heldNode?.kind === "component" ? heldNode.id : null,
      tap() { if (!pausedRef.current) inspectNode(heldNode?.id ?? null); },
      reset() { if (!pausedRef.current) onDoubleClick(); },
      move({ dx, dy, scale, angle, depth, hands }) {
        if (pausedRef.current || dragMode !== "none") return;
        const clamp = THREE.MathUtils.clamp;
        camZ = clamp(camZ * Math.exp(-depth), 4.4, fitDistance() * 1.8);
        if (hands === 2) {
          targetPanX = clamp(targetPanX + dx * 0.008, -3.6, 3.6);
          targetPanY = clamp(targetPanY - dy * 0.008, -2.6, 2.6);
          rotZ = clamp(rotZ - angle, -1.1, 1.1);
          targetRingSpread = clamp(targetRingSpread * scale, 0.72, 1.88);
        } else {
          rotY += dx * 0.009;
          rotX = clamp(rotX + dy * 0.008, -1.05, 1.05);
        }
      },
    });
    dom.style.touchAction = "none";
    dom.style.cursor = "grab";
    const clearHover = () => setHoveredId(null);
    const onCancel = () => { dragMode = "none"; clearHover(); };
    dom.addEventListener("pointerleave", clearHover);
    dom.addEventListener("pointercancel", onCancel);
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("dblclick", onDoubleClick);
    dom.addEventListener("contextmenu", onContextMenu);
    dom.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let raf = 0;
    const worldPos = new THREE.Vector3();

    const labels = new Map(
      Array.from(labelsLayerRef.current?.querySelectorAll<HTMLButtonElement>("[data-graph-label]") ?? [])
        .map(el => [el.dataset.graphLabel!, el] as const)
    );
    const labelOrder = [...nodes];
    const animate = () => {
      if (!pausedRef.current && !document.hidden) {
        const focusId = dropTargetRef.current || selectedIdRef.current || hoveredIdRef.current;
        if (dragMode === "none") {
          if (motion.matches || focusId || hoveredIdRef.current) velX = velY = 0;
          if (orbitingRef.current && !focusId && !hoveredIdRef.current) rotY += 0.0013;
          rotY += velY;
          rotX = Math.max(-1.05, Math.min(1.05, rotX + velX));
          velY *= 0.92;
          velX *= 0.92;
          if (Math.abs(velY) < 0.0001) velY = 0;
          if (Math.abs(velX) < 0.0001) velX = 0;
        }
        panX += (targetPanX - panX) * 0.14;
        panY += (targetPanY - panY) * 0.14;
        ringSpread += (targetRingSpread - ringSpread) * 0.12;

        const g =
          gyroEnabledRef.current && gyroRef?.current
            ? gyroRef.current
            : { x: 0, y: 0 };

        root.rotation.y = rotY + g.x * 0.18;
        root.rotation.x = rotX + g.y * 0.13;
        root.rotation.z += (rotZ - root.rotation.z) * 0.14;
        root.position.set(panX, panY, 0);
        camera.position.z += (camZ - camera.position.z) * 0.12;

        // Scale orbital rings smoothly with ringSpread
        for (const r of orbitRings) {
          r.mesh.scale.set(ringSpread, ringSpread, 1);
        }

        const focusNeighbors = focusId
          ? adjacencyRef.current.get(focusId) ?? new Set<string>()
          : null;

        for (const [id, objs] of nodeMeshes.entries()) {
          const sx = objs.basePos.x * ringSpread;
          const sy = objs.basePos.y * (0.85 + ringSpread * 0.15);
          const sz = objs.basePos.z * ringSpread;
          objs.mesh.position.set(sx, sy, sz);
          objs.halo.position.set(sx, sy, sz);
          objs.hit.position.set(sx, sy, sz);

          const isDrop = id === dropTargetRef.current;
          const isFocus = id === focusId;
          const isNeighbor = Boolean(focusNeighbors?.has(id));
          const targetScale = isDrop ? 1.55 : isFocus ? 1.38 : 1.0;
          objs.mesh.scale.setScalar(
            objs.mesh.scale.x + (targetScale - objs.mesh.scale.x) * 0.14
          );
          const surface = objs.mesh.material as THREE.MeshStandardMaterial;
          surface.emissiveIntensity = isFocus || isDrop ? 0.5 : 0.12;
          surface.opacity =
            !focusId || isFocus || isNeighbor || isDrop ? 0.95 : 0.34;
          objs.halo.visible = isFocus || isDrop || isNeighbor || id === "node-core";
          (objs.halo.material as THREE.MeshBasicMaterial).opacity =
            isDrop || isFocus ? 0.95 : isNeighbor ? 0.55 : 0.22;
        }

        if (focusId !== lastFocus) {
          lastFocus = focusId;
          edges.forEach(([a, b], i) => {
            const color = !focusId ? link : a === focusId || b === focusId ? activeLink : dimLink;
            color.toArray(edgeColors.array, i * 6);
            color.toArray(edgeColors.array, i * 6 + 3);
          });
          edgeColors.needsUpdate = true;
          const priority = (n: GraphNode) => n.id === focusId ? 0 : n.kind === "core" ? 1 :
            n.kind === "route" || n.kind === "preview" ? 2 : n.kind === "component" ? 3 : 4;
          labelOrder.sort((a, b) => priority(a) - priority(b));
        }

        // Update edge coordinates live as rings expand/compress
        const attr = lineGeo.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < edges.length; i++) {
          const [aId, bId] = edges[i];
          const aObj = nodeMeshes.get(aId);
          const bObj = nodeMeshes.get(bId);
          if (!aObj || !bObj) continue;
          const base = i * 6;
          attr.array[base] = aObj.mesh.position.x;
          attr.array[base + 1] = aObj.mesh.position.y;
          attr.array[base + 2] = aObj.mesh.position.z;
          attr.array[base + 3] = bObj.mesh.position.x;
          attr.array[base + 4] = bObj.mesh.position.y;
          attr.array[base + 5] = bObj.mesh.position.z;
        }
        attr.needsUpdate = true;

        renderer.render(scene, camera);

        // Smart Spatial Depth Decluttering:
        // Only show crisp labels on focused node + direct neighbors (or core + route stops at rest)
        const layer = labelsLayerRef.current;
        if (layer) {
          const w = container.clientWidth;
          const h = container.clientHeight;
          const occupied: {x: number; y: number; half: number}[] = [];
          for (const node of labelOrder) {
            const el = labels.get(node.id);
            if (!el) continue;
            const obj = nodeMeshes.get(node.id)?.mesh;
            if (!obj) continue;
            obj.getWorldPosition(worldPos);
            worldPos.project(camera);
            const x = (worldPos.x * 0.5 + 0.5) * w;
            const y = (-worldPos.y * 0.5 + 0.5) * h + container.offsetTop;
            const half = el.offsetWidth / 2 + 4;
            const inFrame = worldPos.z < 1 && worldPos.z > -1 &&
              x > half && x < w - half && y > container.offsetTop + 50 && y < container.offsetTop + h;
            const shouldShow = inFrame &&
              (focusId ? node.id === focusId || Boolean(focusNeighbors?.has(node.id))
                : node.kind !== "material" || ringSpread > 1.38) &&
              !occupied.some(box => Math.abs(x - box.x) < half + box.half && Math.abs(y - box.y) < 34);
            if (shouldShow) occupied.push({x, y, half});
            el.tabIndex = shouldShow ? 0 : -1;
            el.style.opacity = shouldShow
              ? node.id === focusId
                ? "1"
                : "0.84"
              : "0";
            el.style.pointerEvents = shouldShow ? "auto" : "none";
            el.style.zIndex = node.id === focusId ? "20" : "10";
            el.style.transform = `translate3d(${x.toFixed(1)}px, ${(
              y - 18
            ).toFixed(1)}px, 0) translate(-50%, -100%)`;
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
      const zoomRatio = camZ / fitDistance();
      camera.aspect = w / h;
      camZ = Math.max(4.4, zoomRatio * fitDistance());
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      unregister();
      resetView.current = null;
      dom.removeEventListener("pointerleave", clearHover);
      dom.removeEventListener("pointercancel", onCancel);
      motion.removeEventListener("change", onMotionChange);
      pickNodeFnRef.current = null;
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("dblclick", onDoubleClick);
      dom.removeEventListener("contextmenu", onContextMenu);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
      dom.remove();
    };
  }, [nodes, edges, hasNetwork]);

  const panelPlacement: PanelPlacement = isCompact ? mobileEdge : inspectorSide;
  const pushLeft =
    !isCompact &&
    ((inspectorOpen && inspectorSide === "left") ||
      (externalPanelOpen && externalPanelSide === "left"));
  const pushRightDock =
    !isCompact &&
    ((inspectorOpen && inspectorSide === "right") ||
      (externalPanelOpen && externalPanelSide === "right" && !externalPanelIsCorner));
  const pushRightCorner =
    !isCompact &&
    !pushRightDock &&
    externalPanelOpen &&
    externalPanelSide === "right" &&
    externalPanelIsCorner;
  const rightMarginClass = pushRightDock
    ? "mr-[456px] xl:mr-[496px]"
    : pushRightCorner
    ? "mr-[424px]"
    : "";
  const pushCompactBottom = isCompact && inspectorOpen && mobileEdge === "bottom";
  const pushCompactTop = isCompact && inspectorOpen && mobileEdge === "top";

  return (
    <div className="fixed inset-0 bg-[#070A0E] pt-[54px] md:pl-[var(--workspace-rail-w,56px)] overflow-hidden">
      {/* Full-Screen 3D Node Constellation — Supports Multi-Axis Motion & Live Hub Drops */}
      <div
        onDragOver={(e) => {
          if (!activeDragHub && !e.dataTransfer.types.includes(SPATIAL_HUB_MIME)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          const hit = pickNodeFnRef.current?.(e.clientX, e.clientY) ?? null;
          if (hit !== dropTargetId) setDropTargetId(hit);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDropTargetId(null);
        }}
        onDrop={(e) => {
          const hubId =
            e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
            activeDragHub?.id ||
            "";
          if (!hubId) return;
          e.preventDefault();
          const hit =
            pickNodeFnRef.current?.(e.clientX, e.clientY) ?? dropTargetId;
          setDropTargetId(null);
          applyHubDrop(hit, hubId);
        }}
        className={`relative h-full bg-[radial-gradient(ellipse_at_50%_42%,#122A42_0%,#071525_48%,#030812_90%)] overflow-hidden transition-all duration-300 ease-out ${
          pushLeft ? "ml-[456px] xl:ml-[496px]" : ""
        } ${rightMarginClass} ${
          pushCompactBottom ? "pb-[min(54vh,456px)]" : ""
        } ${pushCompactTop ? "pt-[min(54vh,456px)]" : ""}`}
      >
        <div
          ref={mountRef}
          className={graphViewMode === "3d" ? "w-full h-full" : "hidden"}
        />

        {loading && <div role="status" className="absolute inset-0 z-10 grid place-items-center bg-slate-950/90 text-sm text-sky-100">Generating component network…</div>}
        {!loading && !hasNetwork && (
          <div className="absolute inset-0 bg-[#04080B]/70 backdrop-blur-[2px] flex items-center justify-center z-20 px-4">
            <div className="max-w-md rounded-3xl spatial-glass border border-sky-200/20 p-8 text-center grid gap-4 justify-items-center">
              <div className="grid size-14 place-items-center rounded-2xl bg-sky-300/10 border border-sky-200/20 text-sky-200">
                <Network size={26} strokeWidth={1.5} />
              </div>
              <h2 className="text-xl font-semibold tracking-tight text-slate-50">
                Map your supply chain
              </h2>
              <p className="m-0 text-sm text-slate-300 leading-relaxed">
                Research a product to explore how its parts, raw materials and sourcing locations connect.
              </p>
              <button
                type="button"
                onClick={onOpenResearch}
                className="px-4 py-2.5 rounded-xl bg-[#78D5E3] text-[#070A0E] hover:bg-[#F1F5F9] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <MessageSquare size={16} />
                Open Research Chat
              </button>
            </div>
          </div>
        )}

        {hasNetwork && graphViewMode === "2d" && (
          <div className="absolute inset-0 pt-28 sm:pt-16 pb-14 px-3 lg:px-12">
            <MultiChain2DGraph
              key={supplyChain?.productCategory}
              supplyChain={supplyChain}
              routeStops={
                previewStops && previewStops.length > 0 ? previewStops : routeStops
              }
              byId={byId}
              metricsById={metricsById}
              hubOverrides={hubOverrides}
              onLocateOrigin={onLocateOrigin}
              onSelectNodeAsk={onAskAboutNode}
              onOverridePartHub={onOverridePartHub}
              onDropHubOnRoute={onDropHubOnRoute}
              onFocusNode={(picked) => {
                setLayerFilter("all");
                setSelectedId(picked.id);
                setInspectorFullscreenDefault(true);
                setInspectorOpen(true);
              }}
            />
          </div>
        )}

        {/* Smart Decluttered 3D-tracked Labels (Focused + Neighbors Only) */}
        <div
          ref={labelsLayerRef}
          className={
            graphViewMode === "3d"
              ? "pointer-events-none absolute inset-0 overflow-hidden"
              : "hidden"
          }
        >
          {hasNetwork && nodes.map((n) => {
            const isSel = inspectorOpen && activeNode?.id === n.id;
            const isDrop = dropTargetId === n.id;
            const isHov = hoveredId === n.id;
            return (
              <button
                key={n.id}
                data-graph-label={n.id}
                data-hand-part={n.kind === "component" ? n.id : undefined}
                title={n.label}
                type="button"
                onMouseEnter={() => setHoveredId(n.id)}
                onMouseLeave={() =>
                  setHoveredId((prev) => (prev === n.id ? null : prev))
                }
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDropTargetId(n.id);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const hubId =
                    e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
                    activeDragHub?.id ||
                    "";
                  setDropTargetId(null);
                  if (hubId) applyHubDrop(n.id, hubId);
                }}
                onClick={() => {
                  setSelectedId(n.id);
                  setInspectorFullscreenDefault(false);
                  setInspectorOpen(true);
                }}
                style={{ opacity: 0 }}
                className={`absolute top-0 left-0 max-w-[min(200px,45%)] truncate px-2.5 py-1 rounded-[9px] border text-xs font-medium whitespace-nowrap cursor-pointer backdrop-blur-md transition-opacity duration-150 ${
                  isDrop
                    ? "border-[#78D5E3] bg-[#78D5E3]/25 text-[#78D5E3] font-semibold"
                    : isSel || isHov
                    ? "border-[#78D5E3] bg-[#78D5E3]/16 text-[#78D5E3] font-semibold"
                    : n.kind === "preview"
                    ? "border-[#F59E0B]/60 bg-[#3B2609]/85 text-[#FDE68A]"
                    : "border-[#1E2936] bg-[#0B1017]/90 text-[#F1F5F9] hover:border-[#78D5E3]"
                }`}
              >
                {n.label}
              </button>
            );
          })}
        </div>

        {/* Clean Single-Row 3D / 2D Toggle + Product Picker + Filters Popover */}
        {!hasNetwork && <div className="absolute top-3 left-3 z-30">{productPicker}</div>}
        {hasNetwork && (
          <div className="absolute top-3 left-3 right-3 z-20 flex items-center gap-1.5 pointer-events-none [&>*]:pointer-events-auto">
            <div className="rounded-[9px] spatial-glass p-1 flex items-center gap-1 shrink-0">
              {(
                [
                  { id: "3d", label: "3D Orbit" },
                  { id: "2d", label: "2D Chain" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={graphViewMode === m.id}
                  onClick={() => { setHoveredId(null); setGraphViewMode(m.id); }}
                  className={`px-2.5 py-1.5 rounded-[7px] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    graphViewMode === m.id
                      ? "bg-[#38BDF8]/18 text-[#7DD3FC] border border-[#38BDF8]/50"
                      : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {productPicker}

            {graphViewMode === "3d" && hasNetwork && (
              <div ref={filtersRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-label="Graph view filters"
                  aria-expanded={filtersOpen}
                  title="Graph view filters"
                  onClick={() => setFiltersOpen((v) => !v)}
                  className={`relative size-9 rounded-[9px] spatial-glass border flex items-center justify-center cursor-pointer transition-colors ${
                    filtersOpen
                      ? "border-[#78D5E3]/55 bg-[#78D5E3]/14 text-[#78D5E3]"
                      : "border-[#1E2936] text-[#94A3B8] hover:text-[#F1F5F9] hover:border-[#78D5E3]/40"
                  }`}
                >
                  <SlidersHorizontal size={15} />
                  {layerFilter !== "all" && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[#38BDF8]"
                    />
                  )}
                </button>

                {filtersOpen && (
                  <div
                    role="dialog"
                    aria-label="Graph view filters"
                    className="absolute top-full right-0 sm:left-0 sm:right-auto mt-1.5 z-30 w-64 max-w-[calc(100vw-24px)] rounded-[11px] spatial-glass border border-[#1E2936] p-3 shadow-2xl grid gap-3 text-sky-100 fade-slide-in"
                  >
                    <div className="grid gap-1.5">
                      <span className="text-[11px] font-medium text-[#94A3B8]">Layer</span>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            { id: "all", label: "All" },
                            { id: "route", label: "Route" },
                            { id: "parts", label: "Parts" },
                            { id: "materials", label: "Materials" },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            aria-pressed={layerFilter === f.id}
                            onClick={() => { setHoveredId(null); setLayerFilter(f.id); }}
                            className={`px-2.5 py-1.5 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
                              layerFilter === f.id
                                ? "bg-[#78D5E3]/16 text-[#78D5E3] border border-[#78D5E3]/45"
                                : "bg-[#0C141D] text-[#94A3B8] hover:text-[#F1F5F9] border border-[#1E2936]"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-1.5">
                      <label htmlFor="graph-inspect-node" className="text-[11px] font-medium text-[#94A3B8]">
                        Inspect node
                      </label>
                      <select
                        id="graph-inspect-node"
                        aria-label="Inspect a graph node"
                        className="w-full text-xs px-2.5 h-8 rounded-[8px] border border-[#1E2936] bg-[#0C2033] text-[#F1F5F9] cursor-pointer"
                        value={inspectorOpen ? selectedId : ""}
                        onChange={(e) => {
                          setSelectedId(e.target.value);
                          setInspectorFullscreenDefault(false);
                          setInspectorOpen(true);
                          setFiltersOpen(false);
                        }}
                      >
                        <option disabled value="">Inspect node</option>
                        {nodes.map((n) => (
                          <option key={n.id} value={n.id}>{n.label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#1E2936]">
                      <button
                        type="button"
                        aria-label={orbiting ? "Pause orbit" : "Resume orbit"}
                        onClick={() => setOrbiting((v) => !v)}
                        className="h-8 px-2 rounded-[8px] border border-[#1E2936] bg-[#0C141D] hover:border-[#78D5E3]/45 hover:bg-sky-300/10 text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        {orbiting ? <Pause size={13} /> : <Play size={13} />}
                        <span>{orbiting ? "Pause orbit" : "Resume orbit"}</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Reset graph view"
                        onClick={() => resetView.current?.()}
                        className="h-8 px-2 rounded-[8px] border border-[#1E2936] bg-[#0C141D] hover:border-[#78D5E3]/45 hover:bg-sky-300/10 text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <RotateCcw size={13} />
                        <span>Reset view</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Hover-First Floating Telemetry Preview (3D Orbit Mode Only) */}
        {graphViewMode === "3d" && hoveredNode && !inspectorOpen && !dropNotice && (
          <div className="pointer-events-none absolute bottom-[120px] md:bottom-16 max-w-[95%] left-1/2 -translate-x-1/2 z-20 rounded-[10px] spatial-glass px-3.5 py-2 flex items-center gap-3 shadow-[0_14px_40px_rgba(0,0,0,0.65)] fade-slide-in">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#EBF4FA] truncate max-w-[220px]">
                {hoveredNode.label}
              </div>
              <div className="font-mono-code text-[10px] text-[#7DD3FC]">
                {hoveredNode.originName ?? hoveredNode.roleLabel ?? hoveredNode.kind}
              </div>
            </div>
            {hoveredNode.tariffPct != null && (
              <span className="text-xs whitespace-nowrap text-[#FDE68A]">
                ~{hoveredNode.tariffPct}% tariff
              </span>
            )}
          </div>
        )}

        {/* Live Drop Confirmation Notice */}
        {dropNotice && (
          <div className="pointer-events-none absolute bottom-[120px] md:bottom-16 max-w-[95%] left-1/2 -translate-x-1/2 z-30 rounded-[10px] border border-[#78D5E3]/55 bg-[#090D13]/92 backdrop-blur-md px-3.5 py-1.5 text-xs font-semibold text-[#78D5E3] shadow-[0_14px_40px_rgba(0,0,0,0.65)] fade-slide-in">
            {dropNotice}
          </div>
        )}
      </div>

      {/* Floating Click-To-Open Node Telemetry Panel */}
      {hasNetwork && inspectorOpen && activeNode && (
        <SpatialPanelHost
          title={activeNode.label}
          icon={<Network size={15} />}
          placement={panelPlacement}
          defaultFullscreen={inspectorFullscreenDefault}
          headerExtra={
            activeNode.originId ? (
              <button
                type="button"
                onClick={() => onLocateOrigin(activeNode.originId!)}
                className="h-8 px-2 rounded-[8px] border border-transparent bg-transparent text-[#78D5E3] hover:bg-[#78D5E3]/12 text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <MapPin size={12} />
                <span>Locate</span>
              </button>
            ) : undefined
          }
          onFlip={() => {
            if (isCompact) {
              setMobileEdge((e) => (e === "bottom" ? "top" : "bottom"));
            } else {
              setInspectorSide((s) => (s === "left" ? "right" : "left"));
            }
          }}
          onClose={() => {
            setInspectorFullscreenDefault(false);
            setInspectorOpen(false);
          }}
        >
          <div className="flex-1 overflow-y-auto p-4">
            <div className="spatial-focus-inner grid gap-4 content-start">
            <div className="grid grid-cols-2 gap-2">
              {activeNode.score != null && (
                <div className="rounded-[9px] border border-[#1E2936] bg-[#0E141C] px-3 py-2.5 grid gap-0.5">
                  <span className="text-[10px] font-medium text-[#94A3B8]">Hub score</span>
                  <span className="text-base font-semibold tabular-nums text-[#F1F5F9]">
                    {activeNode.score}/100
                  </span>
                </div>
              )}
              {activeNode.tariffPct != null && (
                <div className="rounded-[9px] border border-[#1E2936] bg-[#0E141C] px-3 py-2.5 grid gap-0.5">
                  <span className="text-[10px] font-medium text-[#94A3B8]">Est. tariff</span>
                  <span className="text-base font-semibold tabular-nums text-[#78D5E3]">
                    ~{activeNode.tariffPct}%
                  </span>
                </div>
              )}
              {activeNode.tariffPct == null && activeNode.kind !== "core" && (
                <Readout label="Est. tariff" value="Unavailable" />
              )}
              {activeNode.risk && (
                <Readout label={activeNode.kind === "material" ? "Concentration risk" : "Inputs"}
                  value={activeNode.risk} />
              )}
              <Readout
                label="Layer"
                value={
                  activeNode.kind === "core"
                    ? "Product core"
                    : activeNode.kind === "component"
                    ? "Sub-assembly"
                    : activeNode.kind === "material"
                    ? "Raw material"
                    : activeNode.kind === "preview"
                    ? "Preview route"
                    : activeNode.roleLabel ?? "Active route"
                }
                accent
              />
              <Readout
                label={activeNode.transitDays ? "Transit to U.S." : "Location"}
                value={
                  activeNode.transitDays
                    ? `~${activeNode.transitDays} days`
                    : activeNode.originName ?? "Global"
                }
              />
            </div>

            {connectedNodes.length > 0 && (
              <div className="grid gap-2">
                <span className="text-xs font-medium text-[#94A3B8]">
                  Connected nodes ({connectedNodes.length})
                </span>
                {connectedNodes.map((cn) => (
                  <button key={cn.id} type="button" onClick={() => setSelectedId(cn.id)}
                    className="flex items-center gap-3 px-3 py-2.5 text-left text-xs font-medium text-[#F1F5F9] bg-[#0E141C] rounded-[8px] border border-[#1E2936] hover:border-[#78D5E3]/40 cursor-pointer transition-colors">
                    <span className="shrink-0 size-2 rounded-full" style={{backgroundColor: cn.color}} />
                    <span className="flex-1 truncate">{cn.label}</span>
                    <span className="text-[11px] font-mono-code text-[#94A3B8]">{cn.risk ?? cn.kind}</span>
                    <ChevronRight size={14} className="text-[#94A3B8]" />
                  </button>
                ))}
              </div>
            )}

            <Disclosure label="Supply note">{activeNode.note}</Disclosure>

            {activeNode.originId && (() => {
              const portals = getJurisdictionPortals([activeNode.originId], 3);
              if (portals.length === 0) return null;
              return (
                <div className="grid gap-1.5">
                  <span className="text-[11px] font-medium text-[#94A3B8]">
                    Official portals
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {portals.map((portal) => (
                      <a
                        key={portal.url}
                        href={portal.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[#1E2936] bg-[#0E141C] px-2 py-1 text-[11px] font-medium text-[#CBD5E1] hover:border-[#78D5E3]/55 hover:text-[#78D5E3] transition-colors"
                      >
                        <span className="truncate max-w-[180px]">{portal.label}</span>
                        <ExternalLink size={10} className="shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              );
            })()}

            <button
              type="button"
              onClick={() =>
                onAskAboutNode(
                  `Explain regulations, tariffs, and risks for ${activeNode.label} in my supply chain`
                )
              }
              className="w-full py-2.5 px-3 rounded-[8px] bg-[#F1F5F9] hover:bg-[#FFFFFF] text-[#070A0E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <MessageSquare size={14} />
              <span>Deep dive in Chat</span>
            </button>
            </div>
          </div>
        </SpatialPanelHost>
      )}
    </div>
  );
}
