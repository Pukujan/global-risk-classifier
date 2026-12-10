import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { MapPin, MessageSquare, Network } from "lucide-react";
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
  MeterBar,
  MetricGauge,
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
  score: number;
  tariffPct: number;
  riskScore: number;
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
  preferredViewMode = null,
  onLocateOrigin,
  onAskAboutNode,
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
  preferredViewMode?: { mode: "3d" | "2d"; seq: number } | null;
  onLocateOrigin: (jurisdictionId: string) => void;
  onAskAboutNode: (question: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelsLayerRef = useRef<HTMLDivElement | null>(null);
  const pickNodeFnRef = useRef<((x: number, y: number) => string | null) | null>(
    null
  );

  const [selectedId, setSelectedId] = useState<string>("node-core");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dropNotice, setDropNotice] = useState<string | null>(null);
  const [graphViewMode, setGraphViewMode] = useState<"3d" | "2d">("3d");
  const [layerFilter, setLayerFilter] = useState<GraphLayerFilter>("all");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorFullscreenDefault, setInspectorFullscreenDefault] =
    useState(false);
  const [inspectorSide, setInspectorSide] = useState<"left" | "right">("right");
  const [mobileEdge, setMobileEdge] = useState<"bottom" | "top">("bottom");

  useEffect(() => {
    if (!preferredViewMode) return;
    setGraphViewMode(preferredViewMode.mode);
  }, [preferredViewMode?.seq, preferredViewMode?.mode]);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;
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
    const bestHub = supplyChain?.hubComparisons[0];

    list.push({
      id: "node-core",
      label: prodName,
      kind: "core",
      score: bestHub?.overallScore ?? 82,
      tariffPct: bestHub?.estimatedTariffPct ?? 11,
      riskScore: 48,
      transitDays: bestHub?.transitDaysToUs ?? 21,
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
      const risk = Math.round(
        (highCount / Math.max(1, c.rawMaterials.length)) * 100
      );
      const originId = override ? override.hubId : c.primaryOriginId;
      const originName = override ? `${override.hubName} (Live)` : c.whereToSource;
      const tariff = override
        ? override.tariffPct
        : c.primaryTariffPct ?? (c.primaryOriginId === "cn" ? 25 : 8);

      list.push({
        id: c.id,
        label: override ? `${c.component} [${override.code}]` : c.component,
        kind: "component",
        originId,
        originName,
        score: Math.max(40, 100 - Math.round(risk * 0.4)),
        tariffPct: tariff,
        riskScore: risk,
        transitDays: override ? override.transitDays : c.primaryTransitDays,
        note: override
          ? `${override.hubName}: ${override.note}`
          : `${c.whereToSource}. ${c.tariffNote}.`,
        pos: new THREE.Vector3(
          Math.cos(angle) * 2.25,
          0.65 + 0.35 * Math.sin(angle * 2),
          Math.sin(angle) * 2.25
        ),
        color: override ? "#00F59B" : "#38BDF8",
      });
      links.push(["node-core", c.id]);

      if (showMaterials) {
        c.rawMaterials.slice(0, 2).forEach((m, mIdx) => {
          const mAngle = angle + (mIdx === 0 ? -0.42 : 0.42);
          const mId = `${c.id}-m-${mIdx}`;
          const rVal =
            m.riskLevel === "high" ? 86 : m.riskLevel === "medium" ? 54 : 24;
          list.push({
            id: mId,
            label: m.name,
            kind: "material",
            originId: m.originId,
            originName: m.origin,
            score: 100 - rVal,
            tariffPct: m.originId === "cn" ? 25 : 5,
            riskScore: rVal,
            note: `Raw input sourced primarily from ${m.origin} (${m.riskLevel} concentration risk).`,
            pos: new THREE.Vector3(
              Math.cos(mAngle) * 3.85,
              mIdx === 0 ? 1.45 : 0.2,
              Math.sin(mAngle) * 3.85
            ),
            color: m.riskLevel === "high" ? "#F87171" : "#F59E0B",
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
            ? "Made here"
            : stop.role === "transit"
            ? "Transit hub"
            : "Sell market";
        const nodeId = `route-${stop.id}-${idx}`;
        list.push({
          id: nodeId,
          label: `${shortName} (${
            stop.role === "origin"
              ? "Made"
              : stop.role === "transit"
              ? "Transit"
              : "Sell"
          })`,
          kind: isPreviewMode ? "preview" : "route",
          originId: stop.id,
          originName: loc?.name ?? shortName,
          roleLabel,
          routeRole: stop.role,
          score: hub?.overallScore ?? (stop.role === "sell" ? 80 : 78),
          tariffPct: hub?.estimatedTariffPct ?? (stop.id === "cn" ? 25 : 8),
          riskScore: hub ? 100 - hub.regulatoryEase : 35,
          transitDays: hub?.transitDaysToUs,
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
            : stop.role === "transit"
            ? "#F59E0B"
            : "#00F59B",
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
    if (!nodes.some((n) => n.id === selectedId)) {
      setSelectedId("node-core");
    }
  }, [nodes, selectedId]);

  const activeNode =
    nodes.find((n) => n.id === selectedId) ?? nodes[0] ?? null;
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
    if (!container) return;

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
    const byNodeId = new Map(nodes.map((n) => [n.id, n]));

    for (const [r, y] of [
      [2.25, 0.65],
      [3.85, 0.8],
      [2.95, -1.65],
    ]) {
      const rg = new THREE.TorusGeometry(r, 0.013, 6, 88);
      const rm = new THREE.MeshBasicMaterial({
        color: y < 0 ? "#00F59B" : "#38BDF8",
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
      const geo = new THREE.IcosahedronGeometry(radius, 1);
      const mat = new THREE.MeshBasicMaterial({
        color: node.color,
        wireframe: node.kind === "core",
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
    const lineMat = new THREE.LineBasicMaterial({
      color: "#38BDF8",
      transparent: true,
      opacity: 0.34,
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
    let camZ = 9.6;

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
      } else {
        const hit = pickNode(e.clientX, e.clientY);
        renderer.domElement.style.cursor = hit ? "pointer" : "grab";
        if (hoveredIdRef.current !== hit) {
          setHoveredId(hit);
        }
      }
    };

    const onUp = (e: PointerEvent) => {
      if (dragMode !== "none" && moved < 6) {
        const hit = pickNode(e.clientX, e.clientY);
        if (hit) {
          setSelectedId(hit);
          setInspectorFullscreenDefault(false);
          setInspectorOpen(true);
        } else {
          setInspectorFullscreenDefault(false);
          setInspectorOpen(false);
        }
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
      camZ = 9.6;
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
        camZ = Math.max(4.4, Math.min(15.2, camZ + e.deltaY * 0.0055));
      }
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("dblclick", onDoubleClick);
    dom.addEventListener("contextmenu", onContextMenu);
    dom.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let raf = 0;
    const worldPos = new THREE.Vector3();

    const animate = () => {
      if (!pausedRef.current && !document.hidden) {
        if (dragMode === "none") {
          rotY += 0.002 + velY;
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

        const focusId =
          dropTargetRef.current ||
          hoveredIdRef.current ||
          selectedIdRef.current;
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
          (objs.mesh.material as THREE.MeshBasicMaterial).opacity =
            !focusId || isFocus || isNeighbor || isDrop ? 0.95 : 0.34;
          objs.halo.rotation.z += isFocus || isDrop ? 0.032 : 0.008;
          (objs.halo.material as THREE.MeshBasicMaterial).opacity =
            isDrop || isFocus ? 0.95 : isNeighbor ? 0.55 : 0.22;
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
          for (const node of nodes) {
            const el = layer.querySelector(
              `[data-graph-label="${node.id}"]`
            ) as HTMLElement | null;
            if (!el) continue;
            const obj = nodeMeshes.get(node.id)?.mesh;
            if (!obj) continue;
            obj.getWorldPosition(worldPos);
            worldPos.project(camera);
            const x = (worldPos.x * 0.5 + 0.5) * w;
            const y = (-worldPos.y * 0.5 + 0.5) * h;
            const inFrame =
              worldPos.z < 1 && x > 14 && x < w - 14 && y > 18 && y < h - 18;

            const shouldShow =
              inFrame &&
              (focusId
                ? node.id === focusId || Boolean(focusNeighbors?.has(node.id))
                : node.kind === "core" ||
                  node.kind === "route" ||
                  node.kind === "preview" ||
                  ringSpread > 1.38);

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
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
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
    };
  }, [nodes, edges]);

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
        className={`relative h-full bg-[#050C14]/85 overflow-hidden transition-all duration-300 ease-out ${
          pushLeft ? "ml-[456px] xl:ml-[496px]" : ""
        } ${pushRight ? "mr-[456px] xl:mr-[496px]" : ""} ${
          pushCompactBottom ? "pb-[min(54vh,456px)]" : ""
        } ${pushCompactTop ? "pt-[min(54vh,456px)]" : ""}`}
      >
        <div
          ref={mountRef}
          className={graphViewMode === "3d" ? "w-full h-full" : "hidden"}
        />

        {(!supplyChain || supplyChain.components.length === 0) && routeStops.length === 0 && (
          <div className="absolute inset-0 bg-[#04080B]/70 backdrop-blur-[2px] flex items-center justify-center z-20 px-4">
            <div className="max-w-md rounded-[12px] spatial-glass border border-[#38BDF8]/30 p-5 text-center grid gap-3 justify-items-center">
              <div className="text-sm font-semibold text-[#EBF4FA]">
                No active supply network yet
              </div>
              <p className="m-0 text-xs text-[#90A8BC] leading-relaxed">
                Ask Research Chat about any product or pick an Example in the top bar to map its real parts, raw materials, and manufacturing hubs.
              </p>
              <button
                type="button"
                onClick={() =>
                  onAskAboutNode(
                    "What are the agriculture gaps in India for machinery or gene lab supplies?"
                  )
                }
                className="px-3.5 py-1.5 rounded-[8px] border border-[#00F59B]/55 bg-[#00F59B]/16 text-[#00F59B] hover:bg-[#00F59B]/26 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquare size={13} />
                <span>Start with Research Chat</span>
              </button>
            </div>
          </div>
        )}

        {graphViewMode === "2d" && (
          <div className="absolute inset-0 pt-16 pb-14 px-3 lg:px-[132px]">
            <MultiChain2DGraph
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
                const lowerLabel = picked.label.toLowerCase();
                const matched =
                  nodes.find((n) => n.id === picked.id) ??
                  nodes.find((n) => n.label.toLowerCase() === lowerLabel) ??
                  nodes.find(
                    (n) =>
                      lowerLabel.includes(n.label.toLowerCase()) ||
                      n.label.toLowerCase().includes(lowerLabel.split(" (")[0])
                  ) ??
                  (picked.originId
                    ? nodes.find((n) => n.originId === picked.originId)
                    : undefined) ??
                  nodes[0];
                if (matched) {
                  setSelectedId(matched.id);
                  setInspectorFullscreenDefault(true);
                  setInspectorOpen(true);
                }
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
          {nodes.map((n) => {
            const isSel = inspectorOpen && activeNode?.id === n.id;
            const isDrop = dropTargetId === n.id;
            const isHov = hoveredId === n.id;
            return (
              <button
                key={n.id}
                data-graph-label={n.id}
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
                className={`absolute top-0 left-0 px-2.5 py-1 rounded-[7px] border text-[11px] font-medium whitespace-nowrap cursor-pointer backdrop-blur-md transition-opacity duration-150 ${
                  isDrop
                    ? "border-[#00F59B] bg-[#00F59B]/28 text-[#00F59B] font-semibold"
                    : isSel || isHov
                    ? "border-[#00F59B] bg-[#00F59B]/18 text-[#00F59B] font-semibold"
                    : n.kind === "preview"
                    ? "border-[#F59E0B]/60 bg-[#3B2609]/85 text-[#FDE68A]"
                    : "border-[#94C5E8]/28 bg-[#081118]/86 text-[#EBF4FA] hover:border-[#00F59B]"
                }`}
              >
                {n.label}
              </button>
            );
          })}
        </div>

        {/* Clean 3D / 2D Multi-Chain Toggle + Layer Filter Capsule (Top-Left) */}
        <div className="absolute top-3.5 left-4 z-20 flex items-center gap-1.5">
          <div className="rounded-[9px] spatial-glass p-1 flex items-center gap-1">
            {(
              [
                { id: "3d", label: "3D Orbit" },
                { id: "2d", label: "2D Multi-Chain" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setGraphViewMode(m.id)}
                className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
                  graphViewMode === m.id
                    ? "bg-[#38BDF8]/18 text-[#7DD3FC] border border-[#38BDF8]/50"
                    : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {graphViewMode === "3d" && (
            <div className="rounded-[9px] spatial-glass p-1 flex items-center gap-1">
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
                  onClick={() => setLayerFilter(f.id)}
                  className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
                    layerFilter === f.id
                      ? "bg-[#00F59B]/16 text-[#00F59B] border border-[#00F59B]/45"
                      : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Hover-First Floating Telemetry Preview (3D Orbit Mode Only) */}
        {graphViewMode === "3d" && hoveredNode && !inspectorOpen && !dropNotice && (
          <div className="pointer-events-none absolute top-[62px] left-1/2 -translate-x-1/2 z-20 rounded-[10px] spatial-glass px-3.5 py-2 flex items-center gap-3 shadow-[0_14px_40px_rgba(0,0,0,0.65)] fade-slide-in">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#EBF4FA] truncate max-w-[220px]">
                {hoveredNode.label}
              </div>
              <div className="font-mono-code text-[10px] text-[#7DD3FC]">
                {hoveredNode.originName ?? hoveredNode.roleLabel ?? hoveredNode.kind}
              </div>
            </div>
            <div className="h-6 w-px bg-[#94C5E8]/20" />
            <div className="font-mono-code text-xs font-semibold text-[#00F59B]">
              {hoveredNode.score}/100
            </div>
            <div className="font-mono-code text-[11px] text-[#FDE68A]">
              ~{hoveredNode.tariffPct}%
            </div>
          </div>
        )}

        {/* Live Drop Confirmation Notice */}
        {dropNotice && (
          <div className="pointer-events-none absolute top-[62px] left-1/2 -translate-x-1/2 z-30 rounded-[10px] border border-[#00F59B]/55 bg-[#081118]/92 backdrop-blur-md px-3.5 py-1.5 text-xs font-semibold text-[#00F59B] shadow-[0_14px_40px_rgba(0,0,0,0.65)] fade-slide-in">
            {dropNotice}
          </div>
        )}
      </div>

      {/* Floating Click-To-Open Node Telemetry Panel */}
      {inspectorOpen && activeNode && (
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
                className="h-8 px-2.5 rounded-[7px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#00F59B]/20 shrink-0"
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
            <div className="flex items-start justify-around gap-2">
              <MetricGauge
                value={activeNode.score}
                max={100}
                displayValue={`${activeNode.score}`}
                label="Viability"
                tone={activeNode.score >= 75 ? "accent" : "warn"}
                size={88}
              />
              <MetricGauge
                value={activeNode.tariffPct}
                max={35}
                displayValue={`~${activeNode.tariffPct}%`}
                label="Est. tariff"
                tone={activeNode.tariffPct >= 20 ? "warn" : "accent"}
                size={88}
              />
              <MetricGauge
                value={activeNode.riskScore}
                max={100}
                displayValue={`${activeNode.riskScore}%`}
                label="Risk load"
                tone={
                  activeNode.riskScore >= 65
                    ? "danger"
                    : activeNode.riskScore >= 40
                    ? "warn"
                    : "cyan"
                }
                size={88}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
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
                <span className="text-xs font-semibold text-[#EBF4FA]">
                  Connected nodes ({connectedNodes.length})
                </span>
                {connectedNodes.map((cn) => (
                  <MeterBar
                    key={cn.id}
                    label={cn.label}
                    value={cn.score}
                    detail={`${cn.score}/100`}
                    tone={
                      cn.kind === "route" || cn.kind === "preview"
                        ? "accent"
                        : cn.kind === "material"
                        ? "warn"
                        : "cyan"
                    }
                    onClick={() => setSelectedId(cn.id)}
                  />
                ))}
              </div>
            )}

            <Disclosure label="Supply note">{activeNode.note}</Disclosure>

            <button
              type="button"
              onClick={() =>
                onAskAboutNode(
                  `Explain regulations, tariffs, and risks for ${activeNode.label} in my supply chain`
                )
              }
              className="w-full py-2.5 px-3 rounded-[8px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] hover:bg-[#00F59B]/20 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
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
